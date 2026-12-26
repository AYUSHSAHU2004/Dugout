package com.krikbuzz.prediction;

import com.krikbuzz.match.MatchStore;
import com.krikbuzz.match.OverRef;
import com.krikbuzz.scoring.MatchState;
import com.krikbuzz.web.ApiException;
import java.util.concurrent.locks.ReentrantLock;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;

@Service
public class PredictionService {

    private final MatchStore matches;
    private final PredictionStore predictions;
    private final TransactionTemplate transaction;

    // One prediction at a time, in the order in which they came. PostgreSQL lets new readers share the lock
    // while a ball is waiting for it, so without this a crowd of fans could hold up the next ball for seconds.
    private final ReentrantLock turn = new ReentrantLock(true);

    public PredictionService(MatchStore matches, PredictionStore predictions, TransactionTemplate transaction) {
        this.matches = matches;
        this.predictions = predictions;
        this.transaction = transaction;
    }

    public Prediction predict(String matchId, long userId, PredictionRequest request) {
        int innings = wholeNumber("innings", request.innings(), 2);
        int over = wholeNumber("over", request.over(), OverRef.LAST_OVER);
        String bucket = bucket(request.bucket());
        turn.lock();
        try {
            return transaction.execute(status -> save(matchId, userId, innings, over, bucket));
        } catch (DuplicateKeyException e) {
            // The unique constraint decides, so two requests at the same moment cannot both succeed.
            throw new ApiException(HttpStatus.CONFLICT, "ALREADY_PREDICTED",
                    "You already have a pick for this over. A pick cannot be changed.");
        } catch (DataIntegrityViolationException e) {
            // A valid token of an account that is no longer in the database.
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Please log in to do this.");
        } finally {
            turn.unlock();
        }
    }

    private Prediction save(String matchId, long userId, int innings, int over, String bucket) {
        // Until this transaction ends, no ball can be bowled. So the over cannot start after the check.
        MatchState state = matches.findAndShare(matchId).state();
        Integer run = PredictionRules.runFor(state, innings, over);
        if (run == null) {
            throw new ApiException(HttpStatus.CONFLICT, "PREDICTION_LOCKED",
                    "This over has already started, so it is too late to predict it. Try the next one.");
        }
        return predictions.insert(userId, matchId, run, innings, over, bucket);
    }

    private int wholeNumber(String name, JsonNode value, int max) {
        if (value == null || !value.isInt() || value.intValue() < 1 || value.intValue() > max) {
            throw invalid(name + " must be a whole number from 1 to " + max + ".");
        }
        return value.intValue();
    }

    private String bucket(JsonNode value) {
        if (value == null || !value.isString() || !PredictionRules.BUCKETS.contains(value.stringValue())) {
            throw invalid("bucket must be \"0-5\", \"6-10\" or \"11+\".");
        }
        return value.stringValue();
    }

    private ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_INPUT", message);
    }
}
