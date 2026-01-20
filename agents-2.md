# LinkedIn Integration with Pipedream Connect

This document explains how we built a LinkedIn OAuth integration using Pipedream Connect, allowing users to authenticate with LinkedIn and publish posts via the API.

## Overview

This project demonstrates how to use **Pipedream Connect** to:
1. Handle OAuth authentication for end users
2. Use pre-built LinkedIn actions to post content
3. Build a simple web app that integrates with LinkedIn without managing OAuth tokens directly

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Frontend      │────▶│   Express       │────▶│   Pipedream     │
│   (Browser)     │     │   Server        │     │   Connect API   │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                                        │
                                                        ▼
                                                ┌─────────────────┐
                                                │   LinkedIn      │
                                                │   API           │
                                                └─────────────────┘
```

## Key Concepts

### 1. Pipedream Connect

Pipedream Connect allows you to offer OAuth-based integrations to your users without:
- Building your own OAuth flow
- Managing refresh tokens
- Storing sensitive credentials

### 2. Connect Tokens

To initiate an OAuth flow, you first create a **Connect Token** from your backend:

```javascript
const tokenResponse = await client.createConnectToken({
  external_user_id: 'user-123',  // Your app's user identifier
  success_redirect_uri: 'http://localhost:3000/callback',
  error_redirect_uri: 'http://localhost:3000/callback?error=failed',
});
```

### 3. Connect Link

The Connect Link is a URL that opens Pipedream's OAuth UI:

```
https://pipedream.com/_static/connect.html?token={token}&connectLink=true&app=linkedin
```

When users complete the OAuth flow, they're redirected to your callback URL with the account ID.

### 4. Pre-built Actions

Pipedream provides pre-built actions for common operations. Instead of making raw API calls, you invoke these actions:

```javascript
// List available actions for an app
GET /v1/connect/{project_id}/actions?app=linkedin

// Run an action
POST /v1/connect/{project_id}/actions/run
{
  "id": "linkedin-create-text-post-user",
  "external_user_id": "user-123",
  "configured_props": {
    "linkedin": { "authProvisionId": "apn_xxxxx" },
    "text": "Hello LinkedIn!",
    "visibility": "PUBLIC"
  }
}
```

## Implementation Details

### Authentication Flow

1. **User clicks "Connect LinkedIn"** in the frontend
2. **Backend creates a Connect Token** using Pipedream SDK
3. **Frontend opens popup** with the Connect Link URL
4. **User completes OAuth** in Pipedream's UI
5. **Pipedream redirects** to callback URL with account ID
6. **Account is stored** and associated with the external user ID

### Backend Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/connect-token` | POST | Generate a Connect Token for OAuth flow |
| `/api/accounts` | GET | List connected LinkedIn accounts for a user |
| `/api/linkedin-actions` | GET | List available LinkedIn actions |
| `/api/post` | POST | Publish a text post to LinkedIn |
| `/callback` | GET | OAuth callback handler |

### Key Files

```
linkedin-integration/
├── server.js          # Express backend with all API endpoints
├── public/
│   └── index.html     # Frontend UI
├── package.json       # Dependencies
├── .env               # Environment variables (not in git)
└── .env.example       # Environment template
```

## Pipedream SDK Usage

### Initialize the Backend Client

```javascript
import { createBackendClient } from '@pipedream/sdk';

const client = createBackendClient({
  credentials: {
    clientId: process.env.PIPEDREAM_CLIENT_ID,
    clientSecret: process.env.PIPEDREAM_CLIENT_SECRET,
  },
  projectId: process.env.PIPEDREAM_PROJECT_ID,
  environment: 'development',
});
```

### Get OAuth Access Token

For direct API calls, get an access token via client credentials:

```javascript
const response = await fetch('https://api.pipedream.com/v1/oauth/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: PIPEDREAM_CLIENT_ID,
    client_secret: PIPEDREAM_CLIENT_SECRET,
  }),
});

const { access_token } = await response.json();
```

### List Connected Accounts

```javascript
const response = await fetch(
  `https://api.pipedream.com/v1/connect/${PROJECT_ID}/accounts?external_user_id=user-123&app=linkedin`,
  {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'x-pd-environment': 'development',
    },
  }
);
```

### Run a Pre-built Action

```javascript
const response = await fetch(
  `https://api.pipedream.com/v1/connect/${PROJECT_ID}/actions/run`,
  {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'x-pd-environment': 'development',
    },
    body: JSON.stringify({
      id: 'linkedin-create-text-post-user',
      external_user_id: 'user-123',
      configured_props: {
        linkedin: { authProvisionId: accountId },
        text: 'Hello from Pipedream Connect!',
        visibility: 'PUBLIC',
      },
    }),
  }
);
```

## Available LinkedIn Actions

Retrieved via the `/v1/connect/{project_id}/actions?app=linkedin` endpoint:

| Action Key | Name | Description |
|------------|------|-------------|
| `linkedin-create-text-post-user` | Create a Simple Post (User) | Post text/article to LinkedIn |
| `linkedin-create-text-post-organization` | Create a Simple Post (Organization) | Post as organization |
| `linkedin-get-current-member-profile` | Get Current Member Profile | Get authenticated user's profile |
| `linkedin-get-member-profile` | Get Member Profile | Get any member's profile |
| `linkedin-create-comment` | Create Comment | Comment on a post |
| `linkedin-create-like-on-share` | Create Like On Share | Like a post |
| `linkedin-analytics-finder` | Analytics Finder | Get analytics data |

## Environment Variables

```bash
# Pipedream OAuth Client Credentials
PIPEDREAM_CLIENT_ID=your_client_id
PIPEDREAM_CLIENT_SECRET=your_client_secret
PIPEDREAM_PROJECT_ID=proj_xxxxx

# Environment (development or production)
PIPEDREAM_PROJECT_ENVIRONMENT=development

# Server port
PORT=3000
```

## OAuth Client Options

### Option 1: Pipedream Managed OAuth (Simpler)
- Pipedream manages the LinkedIn OAuth client
- Users see "Pipedream" during OAuth consent
- Limited to operations supported by pre-built actions
- Text posts work out of the box

### Option 2: Custom OAuth Client (More Control)
- You create your own LinkedIn Developer App
- Users see your app name during consent
- Full access to LinkedIn API features
- Required for some advanced operations

## API Reference

### Pipedream Connect API Base URL
```
https://api.pipedream.com/v1/connect/{project_id}
```

### Required Headers
```
Authorization: Bearer {access_token}
x-pd-environment: development|production
Content-Type: application/json
```

### Key Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/tokens` | POST | Create a Connect Token |
| `/accounts` | GET | List connected accounts |
| `/accounts/{id}` | GET | Get account details |
| `/actions` | GET | List available actions |
| `/actions/run` | POST | Execute an action |

## Troubleshooting

### "route not found" error when running actions
- Ensure you're using `/actions/run` endpoint (not `/actions/{key}/run`)
- Pass the action `id` in the request body, not the URL

### OAuth popup shows 404
- Use the correct Connect Link URL format:
  ```
  https://pipedream.com/_static/connect.html?token={token}&connectLink=true&app=linkedin
  ```

### "No accounts found" after connecting
- Ensure you're filtering by the correct `external_user_id`
- Check that the `x-pd-environment` header matches your setup

## Resources

- [Pipedream Connect Docs](https://pipedream.com/docs/connect)
- [Pipedream Connect API Reference](https://pipedream.com/docs/connect/api)
- [LinkedIn API Documentation](https://learn.microsoft.com/en-us/linkedin/marketing/)
- [Pipedream SDK on npm](https://www.npmjs.com/package/@pipedream/sdk)
