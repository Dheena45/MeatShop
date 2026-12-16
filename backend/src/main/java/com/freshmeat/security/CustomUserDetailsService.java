package com.freshmeat.security;

import com.freshmeat.entity.User;
import com.freshmeat.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import java.util.Collections;
import java.util.List;

@Service
public class CustomUserDetailsService implements UserDetailsService {

    @Autowired
    private UserRepository userRepository;

    @Override
    public UserDetails loadUserByUsername(String identifier) throws UsernameNotFoundException {
        User user = findByIdentifier(identifier)
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + identifier));

        String principal = (user.getEmail() != null && !user.getEmail().isBlank())
                ? user.getEmail()
                : user.getPhone();

        List<GrantedAuthority> authorities = Collections.singletonList(
                new SimpleGrantedAuthority("ROLE_" + user.getRole().name()));

        String encodedPassword = (user.getPassword() != null && !user.getPassword().isBlank())
                ? user.getPassword()
                : "{noop}";

        return org.springframework.security.core.userdetails.User
                .withUsername(principal)
                .password(encodedPassword)
                .authorities(authorities)
                .disabled(!Boolean.TRUE.equals(user.getEnabled()))
                .build();
    }

    public java.util.Optional<User> findByIdentifier(String identifier) {
        if (identifier == null || identifier.isBlank()) {
            return java.util.Optional.empty();
        }
        String trimmed = identifier.trim();
        return userRepository.findByEmailIgnoreCase(trimmed)
                .or(() -> userRepository.findByPhone(trimmed));
    }
}