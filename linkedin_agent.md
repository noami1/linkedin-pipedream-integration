# LinkedIn API Documentation Summary

This document provides a comprehensive summary of the LinkedIn API, derived from the official documentation. It covers authentication, API concepts, best practices, and troubleshooting, with a specific focus on resolving common errors like `426 NONEXISTENT_VERSION`.

## 1. Authentication (OAuth 2.0)

LinkedIn uses OAuth 2.0 for user authorization and API authentication. All APIs require prior authorization.

### 1.1 Authorization Flows

1.  **Member Authorization (3-legged OAuth)**:
    *   **Use Case**: Accessing a member's account to retrieve profile data, post content, or manage ads on their behalf.
    *   **Flow**:
        1.  Redirect member to `https://www.linkedin.com/oauth/v2/authorization`.
        2.  Member approves permissions.
        3.  Callback receives an Authorization Code.
        4.  Exchange Authorization Code for an Access Token via `POST https://www.linkedin.com/oauth/v2/accessToken`.
    *   **Permissions**: Common scopes include `r_liteprofile`, `r_emailaddress`, `w_member_social`.

2.  **Application Authorization (2-legged OAuth)**:
    *   **Use Case**: Accessing APIs that are not member-specific (e.g., some job posting or validation APIs).
    *   **Flow**: Exchange Client ID and Client Secret directly for an access token via `client_credentials` grant type.
    *   **Note**: Not available for Marketing APIs.

### 1.2 Tokens
*   **Access Tokens**: Typically valid for 60 days.
*   **Refresh Tokens**: Available for specific partners (e.g., Marketing). Valid for 1 year. Used to generate new access tokens without user re-interaction.
*   **Token Introspection**: Use the `/introspectToken` endpoint to check if a token is active, its scopes, and usage status.

## 2. API Concepts

LinkedIn APIs are largely built on the **Rest.li** framework (Protocol 2.0).

### 2.1 Request Methods
*   **GET**: Retrieve a specific entity.
*   **BATCH_GET**: Retrieve multiple entities by ID.
*   **FINDER**: Query entities based on criteria (e.g., `q=finderName`).
*   **CREATE (POST)**: Create a new entity.
*   **UPDATE (PUT)**: Overwrite an entire entity.
*   **PARTIAL_UPDATE (POST)**: Update specific fields of an entity (requires `X-RestLi-Method: PARTIAL_UPDATE`).
*   **DELETE**: Remove an entity.
*   **ACTION (POST)**: Perform a specific action (e.g., `?action=actionName`).

### 2.2 URNs (Uniform Resource Names)
*   **Format**: `urn:li:{entityType}:{id}` (e.g., `urn:li:person:123`, `urn:li:organization:456`).
*   **Usage**: Used to identify entities across the platform.
*   **Deconstruction**: Extracting the ID from the URN (e.g., for APIs that require raw IDs).
*   **Decoration**: Expanding a URN referencing another entity to avoid extra API calls.
    *   Syntax: `(id,owner~(localizedFirstName,localizedLastName))`

### 2.3 Field Projections
*   Control which fields are returned to optimize payload size.
*   **Syntax**: `?fields=id,foo,bar`.
*   **Nested**: `?fields=parent:(child1,child2)`.

### 2.4 Pagination
*   **Parameters**: `start` (index, default 0) and `count` (items per page, default 10).

## 3. API Versioning & Troubleshooting (Error 426)

LinkedIn uses a `YYYYMM` versioning format. **It is critical to handle versioning correctly to avoid `426` errors.**

### 3.1 The `LinkedIn-Version` Header
*   **Requirement**: Many APIs require the `LinkedIn-Version` header in the request.
*   **Format**: `YYYYMM` (e.g., `202302`, `202401`).
*   **Retention**: Versions are typically supported for 12 months.

### 3.2 Error 426: Version Header is Deprecated
*   **Cause**: The version specified in `LinkedIn-Version` is too old and has been deprecated.
*   **Resolution**: Update the `LinkedIn-Version` header to a currently supported version (e.g., the current month/year or a recent valid version like `202401` or `202501`).
*   **Warning**: Do not use an 8-digit date format (e.g., `20230201`). Use strictly 6 digits: `YYYYMM`.

## 4. Error Handling

Standard HTTP status codes are used:
*   **400 Bad Request**: Invalid syntax or parameters.
*   **401 Unauthorized**: Missing or invalid access token.
*   **403 Access Denied**: Insufficient permissions (scopes).
*   **429 Rate Limit**: Too many requests. Retry later.
*   **500 Internal Server Error**: LinkedIn server issue.

## 5. Webhooks

*   **Registration**: Must be registered in the Developer Portal.
*   **Validation**: LinkedIn sends a `challengeCode` (GET). Your app must respond with a `challengeResponse` (HMACSHA256 signature of the code using your Client Secret).
*   **Security**: Verify incoming events using the `X-LI-Signature` header.

## 6. Available Solutions

*   **Consumer Solutions**: "Sign In with LinkedIn" and "Share on LinkedIn".
*   **Marketing Solutions**: Campaign management, Ads, Audiences.
*   **Sales Solutions**: Sales Navigator, CRM Sync.
*   **Talent Solutions**: Job posting, Apply Connect.
*   **Learning Solutions**: Accessing learning content and reports.
