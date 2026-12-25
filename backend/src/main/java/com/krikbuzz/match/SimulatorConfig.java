package com.krikbuzz.match;

import java.util.Random;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration
@EnableScheduling
public class SimulatorConfig {

    @Bean
    DeliveryGenerator deliveryGenerator() {
        return new DeliveryGenerator(new Random());
    }
}
