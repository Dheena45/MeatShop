package com.freshmeat.config;

import com.freshmeat.security.JwtAuthFilter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    @Autowired
    private JwtAuthFilter jwtAuthFilter;

    /**
     * Browser origins allowed to call the API with credentials (the JWT
     * Authorization header). Configured in application.properties so the
     * deployed origin can differ from the local Vite dev server without a
     * code change. The legacy same-origin UI on 8080 is kept for compatibility.
     */
    @Value("${app.cors.allowed-origins:http://localhost:5173,http://127.0.0.1:5173}")
    private String allowedOrigins;

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/auth/login", "/api/auth/admin/login",
                                "/api/auth/logout", "/api/auth/customer/**", "/api/auth/forgot-password",
                                "/api/auth/reset-password").permitAll()
                        .requestMatchers("/api/products/**").permitAll()
                        .requestMatchers("/api/categories/**").permitAll()
                        .requestMatchers("/api/offers/public**").permitAll()
                        .requestMatchers("/api/location/reverse-geocode").permitAll()
                        .requestMatchers("/api/files/**").permitAll()
                        .requestMatchers("/uploads/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/reviews").permitAll()
                        .requestMatchers("/api/reviews/recent").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/contact-settings").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/site-settings").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/contact/messages").authenticated()
                        .requestMatchers("/", "/index.html", "/login.html", "/register.html",
                                "/shop.html", "/product-details.html", "/css/**", "/js/**",
                                "/images/**", "/admin/**", "/delivery/**").permitAll()
                        // Admin tree. Every /api/admin/** endpoint — including all
                        // delivery management — is ADMIN only.
                        .requestMatchers("/api/admin/**").hasRole("ADMIN")
                        // Delivery staff: their own API only. A DELIVERY_BOY token
                        // cannot reach products, categories, customers, cart,
                        // orders, reviews, profiles, settings or any admin route.
                        .requestMatchers("/api/delivery/**").hasRole("DELIVERY_BOY")
                        // Customer + admin surface. A delivery boy is intentionally
                        // excluded from all of it.
                        .requestMatchers("/api/cart/**", "/api/orders/**", "/api/addresses/**", "/api/payments/**", "/api/favourites/**")
                        .hasAnyRole("CUSTOMER", "ADMIN")
                        .requestMatchers("/api/profile/**").hasAnyRole("CUSTOMER", "ADMIN")
                        .requestMatchers("/api/reviews/**").hasAnyRole("CUSTOMER", "ADMIN")
                        // Static HTML shells stay public exactly as before; the
                        // page scripts do the "please log in" redirect while the
                        // APIs above stay protected.
                        .anyRequest().permitAll()
                )
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) -> {
                            response.setStatus(401);
                            response.setContentType("application/json");
                            response.getWriter().write(
                                    "{\"success\":false,\"message\":\"Authentication required\",\"status\":401}");
                        })
                        .accessDeniedHandler((request, response, accessDeniedException) -> {
                            // Always answer with a readable message so the UI can
                            // show a toast instead of a generic failure.
                            response.setStatus(403);
                            response.setContentType("application/json");
                            response.getWriter().write(
                                    "{\"success\":false,\"message\":\"You do not have permission to perform this action\",\"status\":403}");
                        })
                )
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList());
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }
}
