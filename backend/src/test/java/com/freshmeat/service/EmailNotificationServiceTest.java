package com.freshmeat.service;

import com.freshmeat.entity.AdminLoginHistory;
import com.freshmeat.entity.User;
import com.freshmeat.enums.Role;
import com.freshmeat.repository.AdminLoginHistoryRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EmailNotificationServiceTest {

    @Mock
    private ObjectProvider<JavaMailSender> mailSenderProvider;

    @Mock
    private JavaMailSender mailSender;

    @Mock
    private AdminLoginHistoryRepository loginHistoryRepository;

    @Test
    void sendsLoginAlertWithIstTimeAndNoSensitiveCredentials() {
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
        when(loginHistoryRepository.save(any(AdminLoginHistory.class))).thenAnswer(inv -> inv.getArgument(0));

        EmailNotificationService service = new EmailNotificationService(mailSenderProvider, loginHistoryRepository);
        ReflectionTestUtils.setField(service, "mailUsername", "security@freshmeat.example");
        ReflectionTestUtils.setField(service, "mailFrom", "security@freshmeat.example");

        User admin = new User();
        admin.setId(1L);
        admin.setName("Store Owner");
        admin.setEmail("owner@freshmeat.example");
        admin.setPassword("$2a$10$secretbcryptvalue");
        admin.setRole(Role.ADMIN);

        AdminLoginHistory history = new AdminLoginHistory();
        history.setId(10L);
        history.setAdminId(1L);
        history.setAdminEmail("owner@freshmeat.example");
        history.setLoginTimestamp(LocalDateTime.of(2026, 12, 10, 13, 30, 0));
        history.setIpAddress("203.0.113.5");
        history.setDevice("Windows PC");
        history.setBrowser("Google Chrome");
        history.setLoginStatus(AdminLoginHistory.STATUS_SUCCESS);
        history.setEmailNotificationStatus(AdminLoginHistory.EMAIL_PENDING);

        service.sendAdminLoginAlertAsync(admin, history);

        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender, times(1)).send(captor.capture());

        SimpleMailMessage msg = captor.getValue();
        assertEquals(EmailNotificationService.LOGIN_ALERT_SUBJECT, msg.getSubject());
        assertArrayEquals(new String[]{"owner@freshmeat.example"}, msg.getTo());
        String body = msg.getText();
        assertNotNull(body);
        assertTrue(body.contains("Store Owner"));
        assertTrue(body.contains("IST"));
        assertTrue(body.contains("203.0.113.5"));
        assertTrue(body.contains("Windows PC"));
        assertTrue(body.contains("Google Chrome"));
        assertTrue(body.contains("SUCCESS"));
        assertTrue(body.contains("SECURITY WARNING"));
        assertFalse(body.contains("$2a$10$secretbcryptvalue"));
        assertEquals(AdminLoginHistory.EMAIL_SENT, history.getEmailNotificationStatus());
        assertEquals(1, history.getEmailAttempts());
    }

    @Test
    void retriesBoundedTimesOnFailureAndDoesNotCrash() {
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
        doThrow(new MailSendException("SMTP timeout")).when(mailSender).send(any(SimpleMailMessage.class));
        when(loginHistoryRepository.save(any(AdminLoginHistory.class))).thenAnswer(inv -> inv.getArgument(0));

        EmailNotificationService service = new EmailNotificationService(mailSenderProvider, loginHistoryRepository);
        ReflectionTestUtils.setField(service, "mailUsername", "security@freshmeat.example");

        User admin = new User();
        admin.setId(1L);
        admin.setName("Store Owner");
        admin.setEmail("owner@freshmeat.example");

        AdminLoginHistory history = new AdminLoginHistory();
        history.setId(11L);
        history.setLoginTimestamp(LocalDateTime.now());
        history.setLoginStatus(AdminLoginHistory.STATUS_SUCCESS);

        assertDoesNotThrow(() -> service.sendAdminLoginAlertAsync(admin, history));

        verify(mailSender, times(3)).send(any(SimpleMailMessage.class));
        assertEquals(AdminLoginHistory.EMAIL_FAILED, history.getEmailNotificationStatus());
        assertEquals(3, history.getEmailAttempts());
        assertNotNull(history.getEmailError());
    }
}
