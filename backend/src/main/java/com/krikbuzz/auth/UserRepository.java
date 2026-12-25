package com.krikbuzz.auth;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface UserRepository extends JpaRepository<User, Long> {

    // lower(...) matches the unique index on lower(email), so this lookup uses the index.
    @Query("select u from User u where lower(u.email) = :email")
    Optional<User> findByLowercaseEmail(String email);
}
