import express from 'express';
import { createBackendClient } from '@pipedream/sdk';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// Validate required environment variables
const requiredEnvVars = ['PIPEDREAM_CLIENT_ID', 'PIPEDREAM_CLIENT_SECRET', 'PIPEDREAM_PROJECT_ID'];
for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.error(`Missing required environment variable: ${envVar}`);
    process.exit(1);
  }
}

const {
  PIPEDREAM_CLIENT_ID,
  PIPEDREAM_CLIENT_SECRET,
  PIPEDREAM_PROJECT_ID,
  PIPEDREAM_PROJECT_ENVIRONMENT = 'development',
} = process.env;

// Initialize Pipedream client
const client = createBackendClient({
  credentials: {
    clientId: PIPEDREAM_CLIENT_ID,
    clientSecret: PIPEDREAM_CLIENT_SECRET,
  },
  projectId: PIPEDREAM_PROJECT_ID,
  environment: PIPEDREAM_PROJECT_ENVIRONMENT,
});

// Cache for Pipedream OAuth access token
let pdAccessToken = null;
let pdTokenExpiresAt = 0;

// Get OAuth access token for Pipedream API
async function getPipedreamAccessToken() {
  if (pdAccessToken && Date.now() < pdTokenExpiresAt - 60000) {
    return pdAccessToken;
  }

  const response = await fetch('https://api.pipedream.com/v1/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: PIPEDREAM_CLIENT_ID,
      client_secret: PIPEDREAM_CLIENT_SECRET,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to get Pipedream access token: ${response.status}`);
  }

  const data = await response.json();
  pdAccessToken = data.access_token;
  pdTokenExpiresAt = Date.now() + (data.expires_in * 1000);
  return pdAccessToken;
}

// Generate a connect link URL for OAuth flow
app.post('/api/connect-token', async (req, res) => {
  try {
    const { externalUserId } = req.body;
    
    if (!externalUserId) {
      return res.status(400).json({ error: 'externalUserId is required' });
    }

    const callbackUrl = `http://localhost:${process.env.PORT || 3000}/callback`;
    
    const tokenResponse = await client.createConnectToken({
      external_user_id: externalUserId,
      success_redirect_uri: callbackUrl,
      error_redirect_uri: `${callbackUrl}?error=connection_failed`,
    });

    const connectLinkUrl = `https://pipedream.com/_static/connect.html?token=${tokenResponse.token}&connectLink=true&app=linkedin`;

    res.json({
      token: tokenResponse.token,
      expiresAt: tokenResponse.expires_at,
      connectLinkUrl,
    });
  } catch (error) {
    console.error('Error creating connect token:', error);
    res.status(500).json({ error: error.message });
  }
});

// OAuth callback handler
app.get('/callback', (req, res) => {
  const { accountId, error } = req.query;
  
  if (error) {
    res.send(`<html><body><h1>Connection Failed</h1><p>Error: ${error}</p><a href="/">Go back</a></body></html>`);
    return;
  }
  
  res.send(`
    <html>
    <head><title>LinkedIn Connected!</title></head>
    <body>
      <h1>LinkedIn Connected Successfully!</h1>
      <p>Account ID: ${accountId || 'Connected'}</p>
      <script>
        if (window.opener) {
          window.opener.postMessage({ type: 'linkedin-connected', accountId: '${accountId || ''}' }, '*');
          window.close();
        } else {
          setTimeout(() => window.location.href = '/', 2000);
        }
      </script>
    </body>
    </html>
  `);
});

// List connected LinkedIn accounts for a user
app.get('/api/accounts', async (req, res) => {
  try {
    const { externalUserId } = req.query;
    
    if (!externalUserId) {
      return res.status(400).json({ error: 'externalUserId is required' });
    }

    const accessToken = await getPipedreamAccessToken();
    
    const response = await fetch(
      `https://api.pipedream.com/v1/connect/${PIPEDREAM_PROJECT_ID}/accounts?` + 
      new URLSearchParams({
        external_user_id: externalUserId,
        app: 'linkedin',
      }),
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'x-pd-environment': PIPEDREAM_PROJECT_ENVIRONMENT,
        },
      }
    );

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Failed to list accounts: ${response.status} - ${text}`);
    }

    const accounts = await response.json();
    res.json(accounts);
  } catch (error) {
    console.error('Error listing accounts:', error);
    res.status(500).json({ error: error.message });
  }
});

// List available LinkedIn actions
app.get('/api/linkedin-actions', async (req, res) => {
  try {
    const accessToken = await getPipedreamAccessToken();
    
    const response = await fetch(
      `https://api.pipedream.com/v1/connect/${PIPEDREAM_PROJECT_ID}/actions?` + new URLSearchParams({
        app: 'linkedin',
      }),
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'x-pd-environment': PIPEDREAM_PROJECT_ENVIRONMENT,
        },
      }
    );

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Failed to list actions: ${response.status} - ${text}`);
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error listing actions:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get component details (props, etc.)
app.get('/api/component/:key', async (req, res) => {
  try {
    const { key } = req.params;
    const accessToken = await getPipedreamAccessToken();
    
    const response = await fetch(
      `https://api.pipedream.com/v1/components/registry/${key}`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
        },
      }
    );

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Failed to get component: ${response.status} - ${text}`);
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error getting component:', error);
    res.status(500).json({ error: error.message });
  }
});

// Run a LinkedIn action using Pipedream's pre-built components
app.post('/api/run-action', async (req, res) => {
  try {
    const { externalUserId, accountId, actionKey, props } = req.body;
    
    if (!externalUserId || !accountId || !actionKey) {
      return res.status(400).json({ error: 'externalUserId, accountId, and actionKey are required' });
    }

    const accessToken = await getPipedreamAccessToken();
    
    // Configure props with the LinkedIn account
    const configuredProps = {
      linkedin: {
        authProvisionId: accountId,
      },
      ...props,
    };

    console.log('Running action:', actionKey, 'with props:', JSON.stringify(configuredProps, null, 2));

    const response = await fetch(
      `https://api.pipedream.com/v1/connect/${PIPEDREAM_PROJECT_ID}/actions/${actionKey}/run`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'x-pd-environment': PIPEDREAM_PROJECT_ENVIRONMENT,
        },
        body: JSON.stringify({
          external_user_id: externalUserId,
          configured_props: configuredProps,
        }),
      }
    );

    const text = await response.text();
    
    if (!response.ok) {
      console.error('Action failed:', response.status, text);
      throw new Error(`Action failed: ${response.status} - ${text}`);
    }

    let result;
    try {
      result = JSON.parse(text);
    } catch {
      result = { raw: text };
    }

    res.json({ 
      success: true, 
      message: 'Action executed successfully!',
      result,
    });
  } catch (error) {
    console.error('Error running action:', error);
    res.status(500).json({ error: error.message });
  }
});

// Simple post endpoint that uses the create-share action
app.post('/api/post', async (req, res) => {
  try {
    const { externalUserId, accountId, text } = req.body;
    
    if (!externalUserId || !accountId || !text) {
      return res.status(400).json({ error: 'externalUserId, accountId, and text are required' });
    }

    const accessToken = await getPipedreamAccessToken();
    
    const configuredProps = {
      linkedin: {
        authProvisionId: accountId,
      },
      text: text,
      visibility: 'PUBLIC',
    };

    console.log('Posting to LinkedIn with props:', JSON.stringify(configuredProps, null, 2));

    // Use the linkedin-create-text-post-user action
    const response = await fetch(
      `https://api.pipedream.com/v1/connect/${PIPEDREAM_PROJECT_ID}/actions/run`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'x-pd-environment': PIPEDREAM_PROJECT_ENVIRONMENT,
        },
        body: JSON.stringify({
          id: 'linkedin-create-text-post-user',
          external_user_id: externalUserId,
          configured_props: configuredProps,
        }),
      }
    );

    const text2 = await response.text();
    console.log('LinkedIn response:', response.status, text2);
    
    if (!response.ok) {
      // If that action doesn't exist, try listing available actions
      if (response.status === 404) {
        throw new Error(`Action not found. Use GET /api/linkedin-actions to see available actions.`);
      }
      throw new Error(`Post failed: ${response.status} - ${text2}`);
    }

    let result;
    try {
      result = JSON.parse(text2);
    } catch {
      result = { raw: text2 };
    }

    res.json({ 
      success: true, 
      message: 'Post published successfully!',
      result,
    });
  } catch (error) {
    console.error('Error posting to LinkedIn:', error);
    res.status(500).json({ error: error.message });
  }
});

// Helper: Make a proxy request to LinkedIn API
// useVersionedApi: true for /rest/* endpoints (new API), false for /v2/* endpoints (legacy)
async function makeLinkedInProxyRequest({ accessToken, externalUserId, accountId, method, path, body = null, extraHeaders = {}, useVersionedApi = false }) {
  const url = `https://api.linkedin.com${path}`;
  const encodedUrl = Buffer.from(url).toString('base64url');
  
  const headers = {
    'Authorization': `Bearer ${accessToken}`,
    'x-pd-environment': PIPEDREAM_PROJECT_ENVIRONMENT,
    ...extraHeaders,
  };

  // Only add versioned headers for /rest/* endpoints (new Li nkedIn API)
  if (useVersionedApi) {
    headers['x-pd-proxy-LinkedIn-Version'] = '202601';
    headers['x-pd-proxy-X-Restli-Protocol-Version'] = '2.0.0';
  }

  if (body) {
    headers['Content-Type'] = 'application/json';
    headers['x-pd-proxy-Content-Type'] = 'application/json';
  }

  const fetchOptions = {
    method,
    headers,
  };

  if (body) {
    fetchOptions.body = JSON.stringify(body);
  }

  const proxyUrl = `https://api.pipedream.com/v1/connect/${PIPEDREAM_PROJECT_ID}/proxy/${encodedUrl}?external_user_id=${encodeURIComponent(externalUserId)}&account_id=${encodeURIComponent(accountId)}`;
  
  console.log(`Proxy ${method} ${path} (versioned: ${useVersionedApi})`);
  const response = await fetch(proxyUrl, fetchOptions);
  const text = await response.text();
  
  if (!response.ok) {
    console.error(`Proxy error: ${response.status}`, text);
    throw new Error(`LinkedIn API error: ${response.status} - ${text}`);
  }
  
  return text ? JSON.parse(text) : { status: response.status };
}

// Post with image to LinkedIn using Connect Proxy
app.post('/api/post-image', async (req, res) => {
  try {
    const { externalUserId, accountId, text, imageUrl } = req.body;
    
    if (!externalUserId || !accountId || !imageUrl) {
      return res.status(400).json({ error: 'externalUserId, accountId, and imageUrl are required' });
    }

    const accessToken = await getPipedreamAccessToken();
    console.log('Starting image post flow...');

    // Step 1: Get user profile to get person URN (using legacy /v2 API - no version header)
    console.log('Step 1: Getting user profile...');
    const profile = await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'GET',
      path: '/v2/me',
      useVersionedApi: false,
    });
    // /v2/me returns { id: "xxxxx", ... } - the id is the member ID
    const personUrn = `urn:li:person:${profile.id}`;
    console.log('Person URN:', personUrn);

    // Step 2: Initialize image upload (using versioned /rest API)
    console.log('Step 2: Initializing image upload...');
    const initResponse = await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'POST',
      path: '/rest/images?action=initializeUpload',
      body: {
        initializeUploadRequest: {
          owner: personUrn,
        },
      },
      useVersionedApi: true,
    });
    
    const uploadUrl = initResponse.value.uploadUrl;
    const imageUrn = initResponse.value.image;
    console.log('Image URN:', imageUrn);

    // Step 3: Download the image and upload to LinkedIn
    console.log('Step 3: Downloading and uploading image...');
    const imageResponse = await fetch(imageUrl);
    if (!imageResponse.ok) {
      throw new Error(`Failed to download image: ${imageResponse.status}`);
    }
    const imageBuffer = await imageResponse.arrayBuffer();
    
    // Upload directly to LinkedIn's upload URL (no proxy needed)
    const uploadResponse = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      body: imageBuffer,
    });
    
    if (!uploadResponse.ok) {
      const uploadError = await uploadResponse.text();
      throw new Error(`Failed to upload image: ${uploadResponse.status} - ${uploadError}`);
    }
    console.log('Image uploaded successfully');

    // Step 4: Create the post with the image (using versioned /rest API)
    console.log('Step 4: Creating post...');
    const postResponse = await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'POST',
      path: '/rest/posts',
      body: {
        author: personUrn,
        commentary: text || '',
        visibility: 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        content: {
          media: {
            id: imageUrn,
          },
        },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      },
      useVersionedApi: true,
    });

    console.log('Post created successfully!');
    res.json({ 
      success: true, 
      message: 'Image post published successfully!',
      result: postResponse,
    });
  } catch (error) {
    console.error('Error posting image to LinkedIn:', error);
    res.status(500).json({ error: error.message });
  }
});

// Post with video to LinkedIn using Connect Proxy
app.post('/api/post-video', async (req, res) => {
  try {
    const { externalUserId, accountId, text, videoUrl } = req.body;
    
    if (!externalUserId || !accountId || !videoUrl) {
      return res.status(400).json({ error: 'externalUserId, accountId, and videoUrl are required' });
    }

    const accessToken = await getPipedreamAccessToken();
    console.log('Starting video post flow...');

    // Step 1: Get user profile to get person URN
    console.log('Step 1: Getting user profile...');
    const profile = await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'GET',
      path: '/v2/me',
      useVersionedApi: false,
    });
    const personUrn = `urn:li:person:${profile.id}`;
    console.log('Person URN:', personUrn);

    // Step 2: Download video to get file size
    console.log('Step 2: Downloading video...');
    const videoResponse = await fetch(videoUrl);
    if (!videoResponse.ok) {
      throw new Error(`Failed to download video: ${videoResponse.status}`);
    }
    const videoBuffer = await videoResponse.arrayBuffer();
    const fileSizeBytes = videoBuffer.byteLength;
    console.log('Video size:', fileSizeBytes, 'bytes');

    // Step 3: Initialize video upload
    console.log('Step 3: Initializing video upload...');
    const initResponse = await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'POST',
      path: '/rest/videos?action=initializeUpload',
      body: {
        initializeUploadRequest: {
          owner: personUrn,
          fileSizeBytes: fileSizeBytes,
          uploadCaptions: false,
          uploadThumbnail: false,
        },
      },
      useVersionedApi: true,
    });
    
    console.log('Init response:', JSON.stringify(initResponse, null, 2));
    const videoUrn = initResponse.value.video;
    const uploadInstructions = initResponse.value.uploadInstructions;
    console.log('Video URN:', videoUrn);
    console.log('Upload instructions count:', uploadInstructions.length);

    // Step 4: Upload video chunks
    console.log('Step 4: Uploading video chunks...');
    const uploadedPartIds = [];
    
    for (const instruction of uploadInstructions) {
      const { uploadUrl, firstByte, lastByte } = instruction;
      const chunk = videoBuffer.slice(firstByte, lastByte + 1);
      
      console.log(`Uploading chunk: bytes ${firstByte}-${lastByte}`);
      const uploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
        body: chunk,
      });
      
      if (!uploadResponse.ok) {
        const uploadError = await uploadResponse.text();
        throw new Error(`Failed to upload video chunk: ${uploadResponse.status} - ${uploadError}`);
      }
      
      // Get the ETag from response headers for finalization
      const etag = uploadResponse.headers.get('etag');
      if (etag) {
        uploadedPartIds.push(etag.replace(/"/g, ''));
      }
    }
    console.log('All video chunks uploaded');

    // Step 5: Finalize video upload
    console.log('Step 5: Finalizing video upload...');
    await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'POST',
      path: '/rest/videos?action=finalizeUpload',
      body: {
        finalizeUploadRequest: {
          video: videoUrn,
          uploadToken: '',
          uploadedPartIds: uploadedPartIds,
        },
      },
      useVersionedApi: true,
    });
    console.log('Video upload finalized');

    // Step 6: Wait for video processing (poll status)
    console.log('Step 6: Waiting for video processing...');
    let videoReady = false;
    let attempts = 0;
    const maxAttempts = 30; // Max 5 minutes (10s intervals)
    
    while (!videoReady && attempts < maxAttempts) {
      attempts++;
      await new Promise(resolve => setTimeout(resolve, 10000)); // Wait 10 seconds
      
      try {
        const statusResponse = await makeLinkedInProxyRequest({
          accessToken,
          externalUserId,
          accountId,
          method: 'GET',
          path: `/rest/videos/${encodeURIComponent(videoUrn)}`,
          useVersionedApi: true,
        });
        
        console.log(`Video status (attempt ${attempts}):`, statusResponse.status);
        
        if (statusResponse.status === 'AVAILABLE') {
          videoReady = true;
        } else if (statusResponse.status === 'PROCESSING_FAILED') {
          throw new Error('Video processing failed on LinkedIn');
        }
      } catch (statusError) {
        console.log('Status check error:', statusError.message);
        // Continue polling
      }
    }
    
    if (!videoReady) {
      console.log('Video still processing, creating post anyway...');
    }

    // Step 7: Create the post with the video
    console.log('Step 7: Creating post...');
    const postResponse = await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'POST',
      path: '/rest/posts',
      body: {
        author: personUrn,
        commentary: text || '',
        visibility: 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        content: {
          media: {
            id: videoUrn,
          },
        },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      },
      useVersionedApi: true,
    });

    console.log('Video post created successfully!');
    res.json({ 
      success: true, 
      message: 'Video post published successfully!',
      result: postResponse,
    });
  } catch (error) {
    console.error('Error posting video to LinkedIn:', error);
    res.status(500).json({ error: error.message });
  }
});

// Post native LinkedIn article using Connect Proxy
app.post('/api/post-article-native', async (req, res) => {
  try {
    const { externalUserId, accountId, title, htmlContent, shareMessage } = req.body;
    
    if (!externalUserId || !accountId || !title || !htmlContent) {
      return res.status(400).json({ error: 'externalUserId, accountId, title, and htmlContent are required' });
    }

    const accessToken = await getPipedreamAccessToken();
    console.log('Starting native article post flow...');

    // Step 1: Get user profile to get person URN
    console.log('Step 1: Getting user profile...');
    const profile = await makeLinkedInProxyRequest({
      accessToken,
      externalUserId,
      accountId,
      method: 'GET',
      path: '/v2/me',
      useVersionedApi: false,
    });
    const personUrn = `urn:li:person:${profile.id}`;
    console.log('Person URN:', personUrn);

    // Step 2: Create the native article using /v2/originalArticles?action=createOrUpdateArticle
    // Based on LinkedIn API docs: https://learn.microsoft.com/en-us/linkedin/compliance/integrations/compliance-events/resource-references/articles
    console.log('Step 2: Creating native article via originalArticles...');
    
    const articleBody = {
      author: personUrn,
      article: {
        title: title,
        content: {
          'com.linkedin.publishing.HtmlContent': {
            htmlText: htmlContent,
          },
        },
        state: 'PUBLISHED',
        authors: [{
          author: personUrn,
          type: 'PRIMARY_AUTHOR',
        }],
      },
      distOptions: {
        publishMessage: {
          text: shareMessage || `Check out my new article: ${title}`,
        },
      },
    };

    console.log('Article body:', JSON.stringify(articleBody, null, 2));

    try {
      // Try with action=createOrUpdateArticle
      const articleResponse = await makeLinkedInProxyRequest({
        accessToken,
        externalUserId,
        accountId,
        method: 'POST',
        path: '/v2/originalArticles?action=createOrUpdateArticle',
        body: articleBody,
        useVersionedApi: false,
      });

      console.log('Native article created successfully!');
      res.json({ 
        success: true, 
        message: 'Native article published successfully!',
        result: articleResponse,
      });
    } catch (actionError) {
      console.log('Action endpoint failed, trying direct POST...');
      console.error('Action error:', actionError.message);
      
      // Fallback: Try direct POST to /v2/originalArticles
      try {
        const directResponse = await makeLinkedInProxyRequest({
          accessToken,
          externalUserId,
          accountId,
          method: 'POST',
          path: '/v2/originalArticles',
          body: articleBody,
          useVersionedApi: false,
        });

        console.log('Article created via direct POST!');
        res.json({ 
          success: true, 
          message: 'Native article published successfully!',
          result: directResponse,
        });
      } catch (directError) {
        console.log('Direct POST failed, trying /rest/originalArticles...');
        
        // Fallback: Try /rest/originalArticles with versioned API
        try {
          const restResponse = await makeLinkedInProxyRequest({
            accessToken,
            externalUserId,
            accountId,
            method: 'POST',
            path: '/rest/originalArticles?action=createOrUpdateArticle',
            body: articleBody,
            useVersionedApi: true,
          });

          console.log('Article created via /rest/originalArticles!');
          res.json({ 
            success: true, 
            message: 'Native article published successfully!',
            result: restResponse,
          });
        } catch (restError) {
          console.error('All article endpoints failed');
          throw new Error(`Article creation failed. Errors: ${actionError.message} | ${directError.message} | ${restError.message}`);
        }
      }
    }
  } catch (error) {
    console.error('Error posting native article to LinkedIn:', error);
    res.status(500).json({ error: error.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`\nEndpoints:`);
  console.log(`  GET  /api/linkedin-actions - List available LinkedIn actions`);
  console.log(`  GET  /api/component/:key   - Get component details`);
  console.log(`  POST /api/post             - Post text to LinkedIn`);
  console.log(`  POST /api/post-image       - Post with image to LinkedIn`);
  console.log(`  POST /api/post-video       - Post with video to LinkedIn`);
  console.log(`  POST /api/post-article-native - Post native LinkedIn article`);
});
