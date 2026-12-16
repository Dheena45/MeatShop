package com.freshmeat.entity;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.AccessType;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Document(collection = "customer_favourites")
@CompoundIndex(name = "idx_fav_user_product", def = "{'userId': 1, 'productId': 1}", unique = true)
@AccessType(AccessType.Type.FIELD)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class CustomerFavourite {

    @Id
    private Long id;

    @Indexed(name = "idx_fav_user")
    private Long userId;

    private Long productId;

    private LocalDateTime createdAt;
}
