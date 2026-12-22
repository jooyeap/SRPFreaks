package com.srpfreaks.backend.service;

import com.srpfreaks.backend.repository.PlayerTierRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 플레이어 구간(D124)의 경계가 실제 DB의 구간표(Flyway V1 + V10 + V23 시드)에서 7,000과 10,000으로 읽히는지 확인한다. Docker가 필요하다(CI에서만 돈다).
 * 프론트 시안의 눈금(~7,000 | 7,000~10,000 | 10,000~)과 같은 숫자다.
 */
@DataJpaTest
@Testcontainers
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@TestPropertySource(properties = "spring.datasource.password=unused")
class PlayerBandDbTest {

    @Container
    @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @Autowired PlayerTierRepository playerTierRepository;

    @Test
    void 시드_구간표에서_경계가_7000과_10000이다() {
        PlayerBand.Bounds bounds = PlayerBand.boundsOf(playerTierRepository.findAllByOrderBySortOrderAsc());

        assertThat(bounds.midMin()).isEqualTo(7000);
        assertThat(bounds.highMin()).isEqualTo(10000);
    }
}
