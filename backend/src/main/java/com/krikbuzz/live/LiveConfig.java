package com.krikbuzz.live;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.Executors;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.web.socket.WebSocketExtension;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

@Configuration
@EnableWebSocket
public class LiveConfig implements WebSocketConfigurer {

    private final LiveSocketHandler handler;

    public LiveConfig(LiveSocketHandler handler) {
        this.handler = handler;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws")
                // The feed is public and uses no cookies, so other sites may read it too.
                .setAllowedOriginPatterns("*")
                .setHandshakeHandler(new NoCompressionHandshakeHandler());
    }

    /** Compression would do the same work again for every fan and keep a buffer in memory for each. */
    private static class NoCompressionHandshakeHandler extends DefaultHandshakeHandler {
        @Override
        protected List<WebSocketExtension> filterRequestedExtensions(ServerHttpRequest request,
                List<WebSocketExtension> requested, List<WebSocketExtension> supported) {
            return List.of();
        }
    }

    // The name matters: with it, Spring Boot does not create a second container of its own.
    @Bean
    RedisMessageListenerContainer redisMessageListenerContainer(
            RedisConnectionFactory connectionFactory, MatchFeeds feeds) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(connectionFactory);
        // BallListenerStarter starts it. Spring would stop the whole app if Redis is down at that moment.
        container.setAutoStartup(false);
        // One thread, so messages are taken in the order in which they arrive.
        container.setTaskExecutor(Executors.newSingleThreadExecutor(Thread.ofVirtual().factory()));
        container.addMessageListener(
                (message, pattern) -> feeds.onRedisMessage(new String(message.getBody(), StandardCharsets.UTF_8)),
                new ChannelTopic(BallPublisher.CHANNEL));
        container.addMessageListener((message, pattern) ->
                        feeds.onRedisFanMessage(new String(message.getBody(), StandardCharsets.UTF_8)),
                new ChannelTopic(FanMessagePublisher.CHANNEL));
        container.addMessageListener((message, pattern) ->
                        feeds.onRedisCommentary(new String(message.getBody(), StandardCharsets.UTF_8)),
                new ChannelTopic(CommentaryPublisher.CHANNEL));
        return container;
    }
}
