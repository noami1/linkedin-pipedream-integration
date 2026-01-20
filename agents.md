# LinkedIn Integration via Pipedream Connect

This documentation describes how to implement LinkedIn integration using Pipedream Connect, specifically focusing on posting functionality (Text, Images, and Articles).

## 1. Overview
Pipedream Connect handles OAuth for your end users, allowing your application to publish content to their LinkedIn profiles or organization pages without managing sensitive credentials or refresh tokens directly.

## 2. Authentication Flow
Before posting, the user must authorize the application:

1. **Backend**: Generate a `Connect Token` for the user.
2. **Frontend**: Redirect the user to the Pipedream Connect URL with the token.
3. **Pipedream**: Handles the OAuth flow with LinkedIn.
4. **Callback**: Returns the unique `account_id` to your app.

## 3. Posting Content
Content posting is handled by invoking "Actions" via the Pipedream Connect API.

**Base API URL**: `https://api.pipedream.com/v1/connect/{project_id}`

### 3.1 Discovering Actions
To ensure you use the correct Action IDs for different post types (Text vs Image), first query the available actions for the LinkedIn app:

```bash
GET /actions?app=linkedin
```

Look for action keys like:
- `linkedin-create-text-post-user` (Text/Article)
- `linkedin-create-image-post-user` (Image)
- `linkedin-create-text-post-organization`
- `linkedin-create-image-post-organization`

### 3.2 Posting Text & Articles
"Articles" are typically shared as text posts containing a URL. LinkedIn automatically generates the preview.

**Action**: `linkedin-create-text-post-user`

**Payload**:
```json
{
  "id": "linkedin-create-text-post-user",
  "external_user_id": "{your_user_id}",
  "configured_props": {
    "linkedin": { "authProvisionId": "{account_id}" },
    "text": "Check out this article! https://example.com/blog/article",
    "visibility": "PUBLIC"
  }
}
```

### 3.3 Posting Images
To post an image, use the `linkedin-create-image-post-user` action. This action typically accepts a publicly accessible URL to the image you wish to post.

**Action**: `linkedin-create-image-post-user`

**Payload**:
```json
{
  "id": "linkedin-create-image-post-user",
  "external_user_id": "{your_user_id}",
  "configured_props": {
    "linkedin": { "authProvisionId": "{account_id}" },
    "text": "Here is a photo from our latest event! 📸",
    "image_url": "https://images.unsplash.com/photo-1579546929518-9e396f3cc809",
    "visibility": "PUBLIC",
    "title": "Event Highlights" // Optional: Image title/alt text
  }
}
```

### 3.4 Posting Videos
Video posting works similarly to images but requires a direct link to the video file.

**Action**: `linkedin-create-video-post-user` (Check availability via `GET /actions`)

**Payload**:
```json
{
  "id": "linkedin-create-video-post-user",
  "external_user_id": "{your_user_id}",
  "configured_props": {
    "linkedin": { "authProvisionId": "{account_id}" },
    "text": "Watch our new feature demo! 🎥",
    "video_url": "https://example.com/videos/demo.mp4",
    "visibility": "PUBLIC",
    "title": "Feature Demo 2024"
  }
}
```

## 4. Implementation Reference

For a deep dive into LinkedIn Platform concepts (URNs, Protocol 2.0, Authentication), see the [LinkedIn Agent Guide](./linkedin_agent.md).

### Backend Client (Node.js)

The following examples use the `@pipedream/sdk` to post different types of content.

```javascript
import { createBackendClient } from '@pipedream/sdk';

const client = createBackendClient({
  credentials: {
    clientId: process.env.PIPEDREAM_CLIENT_ID,
    clientSecret: process.env.PIPEDREAM_CLIENT_SECRET,
  },
  projectId: process.env.PIPEDREAM_PROJECT_ID,
  environment: 'development', // Change to 'production' when ready
});

/**
 * 1. Post Text / Link (Article)
 */
async function postText(userId, accountId, content, linkUrl = null) {
  // If you have a link, append it to the text or rely on LinkedIn parsing it from the body
  const textContent = linkUrl ? `${content}\n\n${linkUrl}` : content;

  return await client.runAction({
    id: 'linkedin-create-text-post-user',
    external_user_id: userId,
    configured_props: {
      linkedin: { authProvisionId: accountId },
      text: textContent,
      visibility: 'PUBLIC'
    }
  });
}

/**
 * 2. Post an Image
 */
async function postImage(userId, accountId, caption, imageUrl, imageTitle = "Image") {
  return await client.runAction({
    id: 'linkedin-create-image-post-user',
    external_user_id: userId,
    configured_props: {
      linkedin: { authProvisionId: accountId },
      text: caption,         // The post body text
      image_url: imageUrl,   // Public URL to the image
      title: imageTitle,     // Accessibility / Alt text title
      visibility: 'PUBLIC'
    }
  });
}

/**
 * 3. Post a Video
 */
async function postVideo(userId, accountId, caption, videoUrl, videoTitle = "Video") {
  return await client.runAction({
    id: 'linkedin-create-video-post-user',
    external_user_id: userId,
    configured_props: {
      linkedin: { authProvisionId: accountId },
      text: caption,
      video_url: videoUrl,   // Public URL to the video file (mp4, etc.)
      title: videoTitle,
      visibility: 'PUBLIC'
    }
  });
}

// Usage Example
// await postImage('user_123', 'apn_xxxxx', 'Check this out!', 'https://mysite.com/pic.jpg');
```

### API Endpoints
- **Create Token**: `POST /tokens`
- **List-Accounts**: `GET /accounts?app=linkedin`
- **Run Action**: `POST /actions/run`

## 5. Troubleshooting
- **404 Not Found**: Verify the `project_id` and that the `environment` matches your tokens.
- **Action Not Found**: Run the "List Actions" endpoint to get the exact ID for image/video posts, as they may update.
- **Auth Error**: Ensure the `authProvisionId` matches the account ID returned from the user's OAuth flow.
- **Error 426 (Nonexistent/Deprecated Version)**: The `LinkedIn-Version` header is invalid, deprecated, or formatted incorrectly.
    - **Context**: LinkedIn versions are time-limited (typically 12 months) and use a `YYYYMM` format.
    - **Fix (Pipedream Action)**: Update the Pipedream action to the latest version. If the action allows a custom version prop, set it to a recent `YYYYMM` (e.g., `202401`).
    - **Fix (Code)**: If making raw API calls, ensure your `LinkedIn-Version` header is strictly 6 digits (`YYYYMM`). **Do NOT** use 8-digit dates (e.g., `20250101`).

