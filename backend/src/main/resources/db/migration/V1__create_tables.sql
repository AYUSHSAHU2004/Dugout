CREATE TABLE users (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         TEXT        NOT NULL,
    password_hash TEXT        NOT NULL,
    name          TEXT        NOT NULL,
    role          TEXT        NOT NULL CHECK (role IN ('fan', 'admin')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A@x.com and a@x.com are the same account.
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE matches (
    id       TEXT   PRIMARY KEY,
    title    TEXT   NOT NULL,
    team_a   TEXT   NOT NULL,
    team_b   TEXT   NOT NULL,
    status   TEXT   NOT NULL,
    state    JSONB  NOT NULL,
    last_seq BIGINT NOT NULL DEFAULT 0,
    run      INT    NOT NULL DEFAULT 1,
    version  BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE balls (
    match_id          TEXT        NOT NULL REFERENCES matches (id),
    seq               BIGINT      NOT NULL,
    run               INT         NOT NULL,
    innings           INT         NOT NULL,
    over_no           INT         NOT NULL,
    ball_in_over      INT         NOT NULL,
    legal             BOOLEAN     NOT NULL,
    payload           JSONB       NOT NULL,
    commentary        TEXT,
    commentary_source TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (match_id, seq)
);

CREATE INDEX balls_over_idx ON balls (match_id, run, innings, over_no);

-- points stays null until the over has been scored.
CREATE TABLE predictions (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT      NOT NULL REFERENCES users (id),
    match_id   TEXT        NOT NULL REFERENCES matches (id),
    run        INT         NOT NULL,
    innings    INT         NOT NULL,
    over_no    INT         NOT NULL,
    bucket     TEXT        NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
    points     INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, match_id, run, innings, over_no)
);

CREATE TABLE chat_messages (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    match_id   TEXT        NOT NULL REFERENCES matches (id),
    user_id    BIGINT      NOT NULL REFERENCES users (id),
    text       TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE innings_summaries (
    match_id TEXT  NOT NULL REFERENCES matches (id),
    run      INT   NOT NULL,
    innings  INT   NOT NULL,
    content  JSONB NOT NULL,
    PRIMARY KEY (match_id, run, innings)
);

CREATE TABLE commentary_bank (
    id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    situation TEXT NOT NULL,
    line      TEXT NOT NULL,
    UNIQUE (situation, line)
);

-- Which app instance is running the simulator for a match, and until when.
CREATE TABLE sim_lease (
    match_id   TEXT        PRIMARY KEY REFERENCES matches (id),
    holder     TEXT        NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);
