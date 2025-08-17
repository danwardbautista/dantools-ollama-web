// Local Ollama client interface
interface OllamaClient {
  chat: {
    completions: {
      create: (params: any, options?: any) => Promise<any>;
    };
  };
  models: {
    list: () => Promise<any>;
  };
}

let ollamaInstance: OllamaClient | null = null;

export const getOpenAIClient = (): OllamaClient => {
  if (!ollamaInstance) {
    ollamaInstance = {
      chat: {
        completions: {
          create: async (params: any, options?: any) => {
            const headers: Record<string, string> = {
              'Content-Type': 'application/json',
            };


            // Filter out OpenAI-specific parameters that Ollama doesn't support
            const {
              reasoning,
              reasoning_effort,
              response_format,
              tool_choice,
              function_call,
              ...ollamaParams
            } = params;

            const response = await fetch('http://localhost:8000/api/v1/chat/completions', {
              method: 'POST',
              headers,
              body: JSON.stringify(ollamaParams),
              signal: options?.signal,
            });

            if (!response.ok) {
              const errorText = await response.text();
              throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
            }

            if (params.stream) {
              return createStreamResponse(response);
            } else {
              return response.json();
            }
          }
        }
      },
      models: {
        list: async () => {
          const response = await fetch('http://localhost:8000/api/models/');
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
          return response.json();
        }
      }
    };
  }
  
  return ollamaInstance;
};

// Create a stream response compatible with OpenAI SDK format
async function* createStreamResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('No response body');

  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue; // Skip empty lines
        
        if (trimmedLine.startsWith('data: ')) {
          const data = trimmedLine.slice(6).trim();
          if (data === '[DONE]') return;
          
          try {
            const chunk = JSON.parse(data);
            yield chunk;
          } catch (e) {
            console.warn('Failed to parse streaming chunk:', data, e);
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export const validateApiKey = async (_apiKey: string): Promise<boolean> => {
  try {
    // Since we're using local Ollama, we just test the connection
    const response = await fetch('http://localhost:8000/api/models/');
    return response.ok;
  } catch {
    return false;
  }
};

export const sanitizeInput = (text: string): string => {
  // Create a temporary div to safely extract text content
  const div = document.createElement("div");
  // Convert line breaks to temporary markers before sanitization
  const marker = '\u200B\u200C\u200D'; // Zero-width characters - extremely unlikely to appear in user text
  const textWithMarkers = text.replace(/\r?\n/g, marker);
  div.innerText = textWithMarkers;
  // Restore line breaks after sanitization
  return div.innerText.replace(new RegExp(marker, 'g'), '\n');
};