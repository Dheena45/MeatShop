package com.freshmeat.cli;

import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.exception.BadRequestException;
import com.freshmeat.exception.DuplicateResourceException;
import com.freshmeat.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminBootstrapCliTest {

    @Mock
    private UserRepository userRepository;

    private PasswordEncoder passwordEncoder;
    private AdminBootstrapCli cli;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder();
        cli = new AdminBootstrapCli(userRepository, passwordEncoder);
    }

    @Test
    void createsAdminWithBcryptPasswordAndEnabledTrue() {
        when(userRepository.countByRole(Role.ADMIN)).thenReturn(0L);
        when(userRepository.existsByEmailIgnoreCase("owner@freshmeat.example")).thenReturn(false);
        when(userRepository.existsByPhone("9876543211")).thenReturn(false);
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(50L);
            return u;
        });

        User created = cli.createAdminAccount(
                "Store Owner",
                "Owner@FreshMeat.Example",
                "+91 98765 43211",
                "StrongPass123!".toCharArray(),
                "StrongPass123!".toCharArray()
        );

        assertEquals(50L, created.getId());
        assertEquals("Store Owner", created.getName());
        assertEquals("owner@freshmeat.example", created.getEmail());
        assertEquals("9876543211", created.getPhone());
        assertEquals(Role.ADMIN, created.getRole());
        assertTrue(Boolean.TRUE.equals(created.getEnabled()));
        assertTrue(passwordEncoder.matches("StrongPass123!", created.getPassword()));
        assertNotEquals("StrongPass123!", created.getPassword());
    }

    @Test
    void rejectsDuplicateAdminEmailOrMobile() {
        when(userRepository.countByRole(Role.ADMIN)).thenReturn(1L);
        assertThrows(BadRequestException.class, () -> cli.createAdminAccount(
                "Second Admin",
                "second@freshmeat.example",
                "9876543212",
                "StrongPass123!".toCharArray(),
                "StrongPass123!".toCharArray()
        ));

        when(userRepository.countByRole(Role.ADMIN)).thenReturn(0L);
        when(userRepository.existsByEmailIgnoreCase("existing@freshmeat.example")).thenReturn(true);
        assertThrows(DuplicateResourceException.class, () -> cli.createAdminAccount(
                "Owner",
                "existing@freshmeat.example",
                "9876543212",
                "StrongPass123!".toCharArray(),
                "StrongPass123!".toCharArray()
        ));

        when(userRepository.existsByEmailIgnoreCase("owner@freshmeat.example")).thenReturn(false);
        when(userRepository.existsByPhone("9876543210")).thenReturn(true);
        assertThrows(DuplicateResourceException.class, () -> cli.createAdminAccount(
                "Owner",
                "owner@freshmeat.example",
                "9876543210",
                "StrongPass123!".toCharArray(),
                "StrongPass123!".toCharArray()
        ));
    }

    @Test
    void rejectsMismatchedPasswords() {
        when(userRepository.countByRole(Role.ADMIN)).thenReturn(0L);
        assertThrows(BadRequestException.class, () -> cli.createAdminAccount(
                "Owner",
                "owner@freshmeat.example",
                "9876543211",
                "StrongPass123!".toCharArray(),
                "OtherPass123!".toCharArray()
        ));
    }
}
