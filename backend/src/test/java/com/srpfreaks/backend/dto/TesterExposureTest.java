package com.srpfreaks.backend.dto;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import java.lang.reflect.RecordComponent;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 테스터 표시(D132)가 남에게 보이는 응답에 섞이지 않게 막는 점검.
 * dto 패키지의 모든 record(안쪽 record 포함)를 훑어, `tester` 칸이 있는 것이 허용한 셋뿐인지 본다.
 */
class TesterExposureTest {

    @Test
    void tester_칸은_본인_정보와_ROOT의_사용자_목록과_변경_요청에만_있다() throws Exception {
        Resource[] classes = new PathMatchingResourcePatternResolver()
                .getResources("classpath*:com/srpfreaks/backend/dto/*.class");
        assertThat(classes.length).isGreaterThan(30);   // 하나도 못 찾았는데 통과하는 일을 막는다

        Set<String> found = new TreeSet<>();
        for (Resource resource : classes) {
            Class<?> type = Class.forName("com.srpfreaks.backend.dto." + resource.getFilename().replace(".class", ""));
            if (!type.isRecord()) {
                continue;
            }
            for (RecordComponent component : type.getRecordComponents()) {
                if (component.getName().toLowerCase().contains("tester")) {
                    found.add(type.getSimpleName());
                }
            }
        }

        assertThat(found).containsExactlyInAnyOrder("UserResponse", "AdminUserResponse", "TesterChangeRequest");
    }
}
