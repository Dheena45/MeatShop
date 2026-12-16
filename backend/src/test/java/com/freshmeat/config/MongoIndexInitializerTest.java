package com.freshmeat.config;

import com.freshmeat.entity.User;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.IndexDefinition;
import org.springframework.data.mongodb.core.index.IndexField;
import org.springframework.data.mongodb.core.index.IndexInfo;
import org.springframework.data.mongodb.core.index.IndexOperations;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import org.springframework.data.mongodb.core.query.Query;

import java.util.Collections;
import java.util.List;
import java.util.Set;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MongoIndexInitializerTest {

    @Mock
    private MongoTemplate mongoTemplate;

    @Mock
    private IndexOperations indexOperations;

    @Test
    void createsMissingIndexesAndNeverDropsConflictingOnes() {
        MongoMappingContext context = new MongoMappingContext();
        context.setSimpleTypeHolder(new MongoCustomConversions(Collections.emptyList()).getSimpleTypeHolder());
        context.setInitialEntitySet(Set.of(User.class));
        context.afterPropertiesSet();

        // Simulate existing non-sparse idx_users_email and idx_users_phone (conflicting)
        // and missing idx_users_role.
        IndexInfo existingEmail = new IndexInfo(
                List.of(IndexField.create("email", Sort.Direction.ASC)),
                "idx_users_email", true, false, null);
        IndexInfo existingPhone = new IndexInfo(
                List.of(IndexField.create("phone", Sort.Direction.ASC)),
                "idx_users_phone", true, false, null);

        when(mongoTemplate.indexOps(User.class)).thenReturn(indexOperations);
        when(mongoTemplate.indexOps("users")).thenReturn(indexOperations);
        when(mongoTemplate.count(any(Query.class), eq("users"))).thenReturn(1L);
        when(indexOperations.getIndexInfo()).thenReturn(List.of(existingEmail, existingPhone));

        MongoIndexInitializer initializer = new MongoIndexInitializer(mongoTemplate, context);
        initializer.run(new DefaultApplicationArguments());

        // Must never drop any index automatically
        verify(indexOperations, never()).dropIndex(anyString());
        // Must create idx_users_role and idx_users_single_admin
        verify(indexOperations, times(2)).createIndex(any(IndexDefinition.class));
    }

    @Test
    void skipsSingleAdminPartialIndexWithoutDeletingWhenMultipleAdminsExist() {
        MongoMappingContext context = new MongoMappingContext();
        context.setSimpleTypeHolder(new MongoCustomConversions(Collections.emptyList()).getSimpleTypeHolder());
        context.setInitialEntitySet(Set.of());
        context.afterPropertiesSet();

        when(mongoTemplate.count(any(Query.class), eq("users"))).thenReturn(2L);

        MongoIndexInitializer initializer = new MongoIndexInitializer(mongoTemplate, context);
        initializer.run(new DefaultApplicationArguments());

        verify(mongoTemplate, never()).remove(any(Query.class), anyString());
        verify(indexOperations, never()).createIndex(any(IndexDefinition.class));
    }
}
