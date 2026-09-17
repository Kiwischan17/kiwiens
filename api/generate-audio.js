export default {
  async fetch(request) {
    if (request.method !== "POST") {
      return Response.json(
        { error: { message: "Method not allowed" } },
        { status: 405 }
      );
    }

    try {
      const apiKey = process.env.GEMINI_API_KEY;

      if (!apiKey) {
        return Response.json(
          {
            error: {
              message: "Gemini API key chưa được cấu hình trên server."
            }
          },
          { status: 500 }
        );
      }

      const body = await request.json();
      const instructions = body?.instructions?.trim();
      const voice = body?.voice || "Kore";

      if (!instructions) {
        return Response.json(
          {
            error: {
              message: "Nội dung tạo audio đang trống."
            }
          },
          { status: 400 }
        );
      }

      if (instructions.length > 8000) {
        return Response.json(
          {
            error: {
              message: "Đoạn văn quá dài. Vui lòng chia thành các đoạn ngắn hơn."
            }
          },
          { status: 413 }
        );
      }

      const geminiResponse = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
        {
          method: "POST",
          signal: request.signal,

          headers: {
            "x-goog-api-key": apiKey,
            "Content-Type": "application/json"
          },

          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: instructions
                  }
                ]
              }
            ],

            generationConfig: {
              responseModalities: ["AUDIO"],

              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: voice
                  }
                }
              }
            }
          })
        }
      );

      const result = await geminiResponse.json();

      return Response.json(result, {
        status: geminiResponse.status
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        return Response.json(
          {
            error: {
              message: "Quá trình tạo audio đã được dừng."
            }
          },
          { status: 499 }
        );
      }

      return Response.json(
        {
          error: {
            message: error?.message || "Không tạo được audio."
          }
        },
        { status: 500 }
      );
    }
  }
};