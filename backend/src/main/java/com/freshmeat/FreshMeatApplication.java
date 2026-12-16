package com.freshmeat;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

@SpringBootApplication
public class FreshMeatApplication {
    public static void main(String[] args) {
        loadDotEnvIfPresent();

        String uri = resolveConfig("SPRING_DATA_MONGODB_URI");
        if (uri == null || uri.isBlank()) {
            uri = resolveConfig("MONGODB_URI");
        }
        if (uri == null || uri.isBlank()) {
            System.err.println("FATAL: Missing MongoDB connection string. Set SPRING_DATA_MONGODB_URI or MONGODB_URI " +
                    "(in your shell environment or in gitignored backend/.env). The app does not use MySQL/JPA/Hibernate.");
            System.exit(1);
        }
        if (uri.startsWith("jdbc:mysql") || uri.contains("mysql")) {
            System.err.println("FATAL: Detected a MySQL JDBC URL. This build expects a MongoDB connection string " +
                    "(mongodb:// or mongodb+srv://). Check your configuration.");
            System.exit(1);
        }
        SpringApplication.run(FreshMeatApplication.class, args);
    }

    static void loadDotEnvIfPresent() {
        List<Path> candidates = List.of(Path.of(".env"), Path.of("backend/.env"));
        for (Path path : candidates) {
            if (!Files.isRegularFile(path)) {
                continue;
            }
            try {
                for (String rawLine : Files.readAllLines(path, StandardCharsets.UTF_8)) {
                    String line = rawLine.trim();
                    if (line.isEmpty() || line.startsWith("#")) {
                        continue;
                    }
                    int eq = line.indexOf('=');
                    if (eq <= 0) {
                        continue;
                    }
                    String key = line.substring(0, eq).trim();
                    String val = line.substring(eq + 1).trim();
                    if ((val.startsWith("\"") && val.endsWith("\""))
                            || (val.startsWith("'") && val.endsWith("'"))) {
                        if (val.length() >= 2) {
                            val = val.substring(1, val.length() - 1);
                        }
                    }
                    if (!key.isEmpty() && System.getenv(key) == null && System.getProperty(key) == null) {
                        System.setProperty(key, val);
                    }
                }
            } catch (IOException ex) {
                System.err.println("Warning: Could not read " + path + ": " + ex.getMessage());
            }
        }
    }

    private static String resolveConfig(String key) {
        String env = System.getenv(key);
        if (env != null && !env.isBlank()) {
            return env;
        }
        return System.getProperty(key);
    }
}
