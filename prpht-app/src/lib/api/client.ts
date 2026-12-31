// API client configuration
const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

export async function apiRequest<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  // Use relative URL if API_URL is not set (same origin)
  // If endpoint already starts with /api, use it as-is
  // Otherwise, prepend API_URL if set
  let url = endpoint;
  if (API_URL && !endpoint.startsWith('/api')) {
    url = `${API_URL}${endpoint}`;
  } else if (!API_URL && !endpoint.startsWith('/')) {
    url = `/${endpoint}`;
  }
  
  try {
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      credentials: 'include', // Include cookies for session
    });

    if (!response.ok) {
      // Try to get response text first
      const responseText = await response.text();

      console.log('=== API ERROR DEBUG ===');
      console.log('Endpoint:', endpoint);
      console.log('URL:', url);
      console.log('Status:', response.status);
      console.log('Status Text:', response.statusText);
      console.log('Response Text:', responseText);
      console.log('======================');

      // Try to parse as JSON
      let errorData: any = {};
      try {
        errorData = JSON.parse(responseText);
      } catch (e) {
        // Not JSON, use the text as error
        errorData = { error: responseText };
      }

      const errorMessage = errorData.error || errorData.details || `API Error: ${response.status} ${response.statusText}`;
      throw new Error(errorMessage);
    }

    return response.json();
  } catch (error: any) {
    // Don't log AbortErrors - these are expected when user cancels a request
    if (error.name !== 'AbortError') {
      console.error(`API request failed: ${endpoint}`, error);
    }
    throw error;
  }
}
