package com.srpfreaks.backend.common.error;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;

import java.time.Clock;

import static org.assertj.core.api.Assertions.assertThat;

/** 잘못된 입력 예외를 로그에 남길 때 사용자가 보낸 값이 들어가지 않는지 확인한다. */
class GlobalExceptionHandlerLogTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler(Clock.systemUTC());
    private final Logger logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private ListAppender<ILoggingEvent> appender;

    @BeforeEach
    void attach() {
        appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
    }

    @AfterEach
    void detach() {
        logger.detachAppender(appender);
    }

    @Test
    void 잘못된_입력_예외의_메시지_원문은_로그에_남지_않는다() {
        ResponseEntity<ApiError> response = handler.handleIllegalArgument(new IllegalArgumentException("값: 비밀-입력값"));

        assertThat(response.getStatusCode().value()).isEqualTo(ErrorCode.VALIDATION_ERROR.getStatus().value());
        assertThat(appender.list).hasSize(1);
        String logged = appender.list.get(0).getFormattedMessage();
        assertThat(logged).doesNotContain("비밀-입력값");
        assertThat(logged).contains("IllegalArgumentException");
    }
}
