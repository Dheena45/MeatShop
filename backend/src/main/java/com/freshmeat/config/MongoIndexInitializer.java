package com.freshmeat.config;

import com.freshmeat.enums.Role;
import lombok.extern.slf4j.Slf4j;
import org.bson.Document;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.data.mongodb.core.index.IndexInfo;
import org.springframework.data.mongodb.core.index.IndexOperations;
import org.springframework.data.mongodb.core.index.MongoPersistentEntityIndexResolver;
import org.springframework.data.mongodb.core.index.MongoPersistentEntityIndexResolver.IndexDefinitionHolder;
import org.springframework.data.mongodb.core.index.PartialIndexFilter;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import org.springframework.data.mongodb.core.mapping.MongoPersistentEntity;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * Safe, idempotent MongoDB index verifier across all {@code @Document} entities.
 * <ul>
 *   <li>Creates missing indexes safely.</li>
 *   <li>Leaves matching indexes untouched.</li>
 *   <li>Enforces the single-ADMIN partial unique index on {@code users} when at most one ADMIN exists,
 *       and logs a conflict without deleting records if multiple ADMINs exist.</li>
 *   <li>Never automatically drops or alters conflicting existing indexes; logs a
 *       clear warning with manual migration steps so data and indexes are
 *       preserved until explicitly approved.</li>
 * </ul>
 */
@Slf4j
@Component
public class MongoIndexInitializer implements ApplicationRunner {

    public static final String SINGLE_ADMIN_INDEX_NAME = "idx_users_single_admin";

    private final MongoTemplate mongoTemplate;
    private final MongoMappingContext mappingContext;

    public MongoIndexInitializer(MongoTemplate mongoTemplate, MongoMappingContext mappingContext) {
        this.mongoTemplate = mongoTemplate;
        this.mappingContext = mappingContext;
    }

    @Override
    public void run(ApplicationArguments args) {
        MongoPersistentEntityIndexResolver resolver = new MongoPersistentEntityIndexResolver(mappingContext);
        for (MongoPersistentEntity<?> entity : mappingContext.getPersistentEntities()) {
            if (!entity.isAnnotationPresent(org.springframework.data.mongodb.core.mapping.Document.class)) {
                continue;
            }
            verifyEntityIndexes(entity, resolver);
        }
        ensureSingleAdminPartialIndex();
    }

    void ensureSingleAdminPartialIndex() {
        long adminCount = 0L;
        try {
            adminCount = mongoTemplate.count(
                    Query.query(Criteria.where("role").is(Role.ADMIN.name())), "users");
        } catch (Exception ex) {
            log.warn("Could not inspect existing ADMIN count in 'users' collection: {}", ex.getMessage());
        }

        if (adminCount > 1) {
            log.error("CONFLICT: Detected {} ADMIN accounts in 'users' collection. Keeping all existing records " +
                    "untouched. Resolve the duplicate ADMIN records manually before enforcing '{}'.",
                    adminCount, SINGLE_ADMIN_INDEX_NAME);
            return;
        }

        IndexOperations indexOps = mongoTemplate.indexOps("users");
        List<IndexInfo> existingIndexes;
        try {
            existingIndexes = indexOps.getIndexInfo();
        } catch (Exception ex) {
            log.warn("Could not inspect indexes on 'users' for single-admin enforcement: {}", ex.getMessage());
            return;
        }

        boolean exists = existingIndexes.stream()
                .anyMatch(info -> SINGLE_ADMIN_INDEX_NAME.equals(info.getName()));
        if (exists) {
            return;
        }

        try {
            Index singleAdminIndex = new Index()
                    .on("role", Sort.Direction.ASC)
                    .named(SINGLE_ADMIN_INDEX_NAME)
                    .unique()
                    .partial(PartialIndexFilter.of(Criteria.where("role").is(Role.ADMIN.name())));
            indexOps.createIndex(singleAdminIndex);
            log.info("Created MongoDB unique partial index '{}' on 'users' to enforce single ADMIN account.",
                    SINGLE_ADMIN_INDEX_NAME);
        } catch (Exception ex) {
            log.warn("Could not create single-admin partial index '{}': {}", SINGLE_ADMIN_INDEX_NAME, ex.getMessage());
        }
    }

    private void verifyEntityIndexes(MongoPersistentEntity<?> entity,
                                     MongoPersistentEntityIndexResolver resolver) {
        Class<?> entityClass = entity.getType();
        String collection = entity.getCollection();
        IndexOperations indexOps = mongoTemplate.indexOps(entityClass);

        List<IndexInfo> existingIndexes;
        try {
            existingIndexes = indexOps.getIndexInfo();
        } catch (Exception ex) {
            log.warn("Could not inspect indexes for collection '{}': {}", collection, ex.getMessage());
            return;
        }

        Iterable<? extends IndexDefinitionHolder> holders = resolver.resolveIndexFor(entity.getTypeInformation());
        for (IndexDefinitionHolder holder : holders) {
            Document options = holder.getIndexDefinition().getIndexOptions();
            Document keys = holder.getIndexDefinition().getIndexKeys();
            String desiredName = options.getString("name");
            boolean desiredUnique = Boolean.TRUE.equals(options.getBoolean("unique"));
            boolean desiredSparse = Boolean.TRUE.equals(options.getBoolean("sparse"));

            IndexInfo match = findMatchingIndex(existingIndexes, desiredName, keys);
            if (match == null) {
                try {
                    indexOps.createIndex(holder.getIndexDefinition());
                    log.info("Created missing MongoDB index '{}' on collection '{}'", desiredName, collection);
                } catch (Exception ex) {
                    log.warn("Could not create index '{}' on collection '{}': {}",
                            desiredName, collection, ex.getMessage());
                }
                continue;
            }

            if (match.isUnique() != desiredUnique || match.isSparse() != desiredSparse) {
                log.warn(
                        "MongoDB index '{}' on collection '{}' has existing options (unique={}, sparse={}) " +
                        "that differ from entity definition (unique={}, sparse={}). Keeping existing index " +
                        "untouched to preserve data. After approval, migrate manually with: " +
                        "db.{}.dropIndex(\"{}\") and restart.",
                        match.getName(), collection, match.isUnique(), match.isSparse(),
                        desiredUnique, desiredSparse, collection, match.getName());
            }
        }
    }

    private IndexInfo findMatchingIndex(List<IndexInfo> existing, String desiredName, Document desiredKeys) {
        for (IndexInfo info : existing) {
            if (desiredName != null && desiredName.equals(info.getName())) {
                return info;
            }
        }
        String desiredKeySig = keySignature(desiredKeys);
        for (IndexInfo info : existing) {
            String existingKeySig = info.getIndexFields().stream()
                    .map(f -> f.getKey() + ":" + (f.getDirection() == org.springframework.data.domain.Sort.Direction.ASC ? 1 : -1))
                    .collect(Collectors.joining(","));
            if (Objects.equals(desiredKeySig, existingKeySig)) {
                return info;
            }
        }
        return null;
    }

    private String keySignature(Document keys) {
        return keys.entrySet().stream()
                .map(e -> e.getKey() + ":" + e.getValue())
                .collect(Collectors.joining(","));
    }
}
