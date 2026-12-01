package com.comok.sample_app;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.List;


@RestController
public class MemoController {
    private final JdbcTemplate jdbc;

    public MemoController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/api/memos")
    public List<String> memos() {
        return jdbc.queryForList("SELECT content FROM memo", String.class);
    }
}