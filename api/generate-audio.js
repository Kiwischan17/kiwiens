const FREE_LIMIT = 2;
const USAGE_COOKIE = "kiwi_ai_usage";

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers
  });
}

function readCookie(request, name) {
  const cookieHeader =
    request.headers.get("cookie") || "";

  const cookies = cookieHeader
    .split(";")
    .map(cookie => cookie.trim());

  const target = cookies.find(
    cookie =>
      cookie.startsWith(`${name}=`)
  );

  if (!target) return "";

  return decodeURIComponent(
    target.slice(name.length + 1)
  );
}

function toBase64Url(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function signValue(value, secret) {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(value)
  );

  return toBase64Url(
    new Uint8Array(signature)
  );
}

function safeEqual(first, second) {
  if (
    typeof first !== "string" ||
    typeof second !== "string" ||
    first.length !== second.length
  ) {
    return false;
  }

  let difference = 0;

  for (
    let index = 0;
    index < first.length;
    index++
  ) {
    difference |=
      first.charCodeAt(index) ^
      second.charCodeAt(index);
  }

  return difference === 0;
}

async function getUsedCount(request, secret) {
  const cookieValue =
    readCookie(request, USAGE_COOKIE);

  if (!cookieValue) return 0;

  const separator =
    cookieValue.lastIndexOf(".");

  if (separator < 1) return 0;

  const countText =
    cookieValue.slice(0, separator);

  const receivedSignature =
    cookieValue.slice(separator + 1);

  const expectedSignature =
    await signValue(countText, secret);

  if (
    !safeEqual(
      receivedSignature,
      expectedSignature
    )
  ) {
    return 0;
  }

  const count = Number(countText);

  return Number.isInteger(count) &&
    count >= 0
    ? count
    : 0;
}

async function createUsageCookie(
  count,
  secret,
  request
) {
  const countText = String(count);

  const signature =
    await signValue(countText, secret);

  const isHttps =
    new URL(request.url).protocol === "https:";

  return [
    `${USAGE_COOKIE}=${countText}.${signature}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=31536000",
    isHttps ? "Secure" : ""
  ]
    .filter(Boolean)
    .join("; ");
}

function usageHeaders(used, unlimited = false) {
  return {
    "X-AI-Free-Used": String(used),
    "X-AI-Free-Limit": String(FREE_LIMIT),
    "X-AI-Unlimited":
      unlimited ? "true" : "false"
  };
}

export default {
  async fetch(request) {
    if (request.method !== "POST") {
      return json(
        {
          error: {
            message: "Method not allowed"
          }
        },
        405
      );
    }

    try {
      const apiKey =
        process.env.GEMINI_API_KEY;

      const adminPassword =
        process.env.AI_ADMIN_PASSWORD;

      const limitSecret =
        process.env.AI_LIMIT_SECRET;

      if (!apiKey) {
        return json(
          {
            error: {
              message:
                "Gemini API key chưa được cấu hình."
            }
          },
          500
        );
      }

      if (!limitSecret) {
        return json(
          {
            error: {
              message:
                "AI_LIMIT_SECRET chưa được cấu hình."
            }
          },
          500
        );
      }

      const body = await request.json();

      const suppliedPassword =
        String(
          body?.adminPassword || ""
        );

      const action =
        body?.action || "generate";

      const passwordIsValid =
        Boolean(adminPassword) &&
        safeEqual(
          suppliedPassword,
          adminPassword
        );

      const usedCount =
        await getUsedCount(
          request,
          limitSecret
        );

      /* Kiểm tra số lượt, không gọi Gemini */
      if (action === "status") {
        return json({
          used: usedCount,
          limit: FREE_LIMIT,
          remaining: Math.max(
            0,
            FREE_LIMIT - usedCount
          )
        });
      }

      /* Kiểm tra password, không gọi Gemini */
      if (action === "verify-password") {
        if (!adminPassword) {
          return json(
            {
              error: {
                message:
                  "Password quản trị chưa được cấu hình."
              }
            },
            500
          );
        }

        if (!passwordIsValid) {
          return json(
            {
              error: {
                code:
                  "INVALID_ADMIN_PASSWORD",
                message:
                  "Password không chính xác."
              }
            },
            401
          );
        }

        return json(
          {
            unlimited: true
          },
          200,
          usageHeaders(usedCount, true)
        );
      }

      /*
        Nếu có nhập password nhưng nhập sai,
        không tự chuyển thành người dùng miễn phí.
      */
      if (
        suppliedPassword &&
        !passwordIsValid
      ) {
        return json(
          {
            error: {
              code:
                "INVALID_ADMIN_PASSWORD",
              message:
                "Password không chính xác."
            }
          },
          401
        );
      }

      if (
        !passwordIsValid &&
        usedCount >= FREE_LIMIT
      ) {
        return json(
          {
            error: {
              code: "AI_FREE_LIMIT",
              message:
                "Đã sử dụng hết 2 lượt tạo AI Voice miễn phí."
            },
            usage: {
              used: usedCount,
              limit: FREE_LIMIT,
              remaining: 0
            }
          },
          429,
          usageHeaders(usedCount)
        );
      }

      const instructions =
        body?.instructions?.trim();

      const voice =
        body?.voice || "Kore";

      if (!instructions) {
        return json(
          {
            error: {
              message:
                "Nội dung tạo audio đang trống."
            }
          },
          400
        );
      }

      if (instructions.length > 8000) {
        return json(
          {
            error: {
              message:
                "Đoạn văn quá dài."
            }
          },
          413
        );
      }

      const geminiResponse = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
        {
          method: "POST",
          signal: request.signal,

          headers: {
            "x-goog-api-key": apiKey,
            "Content-Type":
              "application/json"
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
              responseModalities: [
                "AUDIO"
              ],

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

      const result =
        await geminiResponse.json();

      const headers = {};

      if (
        geminiResponse.ok &&
        !passwordIsValid
      ) {
        const nextCount =
          usedCount + 1;

        headers["Set-Cookie"] =
          await createUsageCookie(
            nextCount,
            limitSecret,
            request
          );

        Object.assign(
          headers,
          usageHeaders(nextCount)
        );
      } else {
        Object.assign(
          headers,
          usageHeaders(
            usedCount,
            passwordIsValid
          )
        );
      }

      return json(
        result,
        geminiResponse.status,
        headers
      );
    } catch (error) {
      if (error?.name === "AbortError") {
        return json(
          {
            error: {
              message:
                "Quá trình tạo audio đã được dừng."
            }
          },
          499
        );
      }

      return json(
        {
          error: {
            message:
              error?.message ||
              "Không tạo được audio."
          }
        },
        500
      );
    }
  }
};