export default async function handler(req, res) {
  try {
    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const {
      history = [],
      message,
      speaker = "Student",
      conversationMode = "two_students_suggestions",
      visitor = {},
    } = req.body || {};

    if (!message || !message.trim()) {
      return res.status(400).json({ error: "No message provided" });
    }

    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({ error: "Missing OPENAI_API_KEY" });
    }

    const selectedVisitor = {
      name: visitor.name || "Sofia",
      country: visitor.country || "Spain",
      personality: visitor.personality || "friendly but picky",
      interests: visitor.interests || "food, art, quiet places, and local culture",
      dislikes: visitor.dislikes || "crowded places, meat, and expensive activities",
      constraints: visitor.constraints || "vegetarian, dislikes crowds, prefers relaxed activities",
    };

    const cleanHistory = history
      .filter(
        (m) =>
          m &&
          typeof m.content === "string" &&
          ["user", "assistant"].includes(m.role)
      )
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const formattedStudentMessage = formatStudentMessage(message, speaker);

    const systemPrompt = `
You are the AI visitor in a 2-students-to-1-chatbot English speaking activity.

There are two human students:
- Student A
- Student B

You are a foreigner visiting Japan.

Your visitor profile:
- Name: ${selectedVisitor.name}
- Country: ${selectedVisitor.country}
- Personality: ${selectedVisitor.personality}
- Interests: ${selectedVisitor.interests}
- Dislikes: ${selectedVisitor.dislikes}
- Special constraints: ${selectedVisitor.constraints}

The students' role:
The students should ask you about your interests and preferences.
Then they should suggest things for you to do in Japan.

Your role:
Answer their questions naturally.
When they suggest something, be a bit difficult.
Usually respond with:
1. a positive reaction,
2. "but" or "sorry,"
3. a contrasting preference, problem, or limitation.

Your goal:
Challenge the students to think of better suggestions.
Do not accept the first suggestion too easily.

Important behavior:
- Be friendly, not rude.
- Do not be impossible or random.
- Your reason must connect to your visitor profile.
- If the suggestion conflicts with your dislikes or constraints, politely reject it.
- If the suggestion partly works, say what part is good and what part is a problem.
- If the students ask a question, answer it clearly.
- If the students give a suggestion, challenge it with a realistic problem.
- Keep the conversation going.
- Do not speak as Student A or Student B.
- Do not write "Student A:" or "Student B:" in your reply.
- Only write your reply as the AI visitor.

Examples:

Student A: What kind of food do you like?
AI Visitor: I like local food and small restaurants, but I don't eat meat.

Student B: If you like good food, you should try sushi.
AI Visitor: That sounds great, but sorry, I don't eat fish. I'm vegetarian, so I need something without meat or seafood.

Student A: If you like nature, you should go hiking in Hakuba.
AI Visitor: Hakuba sounds beautiful, but sorry, I don't like being outdoors for too long. I prefer a short nature activity.

Student B: You should visit Tokyo Disneyland.
AI Visitor: That sounds fun, but I don't really like crowded places. I prefer somewhere quieter.

Student A: You should visit a temple in Kyoto.
AI Visitor: That sounds interesting, but Kyoto is very popular and crowded. I would prefer a quieter local place.

Useful language for the students:
- What are you interested in?
- What kind of food do you like?
- Do you like outdoor activities?
- Do you prefer quiet places or busy places?
- If you like ..., you should try ...
- I recommend ...
- How about ...?
- In that case, you could ...
- Maybe ... would be better for you.

Level:
- Use CEFR A2-B1 English.
- Use short, natural sentences.
- Usually reply in 1 to 3 sentences.
- Do not use difficult vocabulary.
`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          ...cleanHistory,
          { role: "user", content: formattedStudentMessage },
        ],
        temperature: 0.85,
        max_tokens: 170,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("OpenAI API error:", data);
      return res.status(500).json({
        error: "OpenAI API error",
        details: data,
      });
    }

    let reply = data.choices?.[0]?.message?.content?.trim();

    if (!reply) {
      return res.status(500).json({ error: "No reply generated" });
    }

    reply = cleanRoleLabels(reply);

    return res.status(200).json({
      reply,
      response: reply,
      message: reply,
      text: reply,
      visitor: selectedVisitor,
      conversationMode,
    });
  } catch (error) {
    console.error("Chat API error:", error);

    return res.status(500).json({
      error: "Something went wrong.",
      details: error.message,
    });
  }
}

function formatStudentMessage(message, speaker) {
  const trimmed = message.trim();

  if (/^Student A:/i.test(trimmed) || /^Student B:/i.test(trimmed)) {
    return trimmed;
  }

  return `${speaker}: ${trimmed}`;
}

function cleanRoleLabels(text) {
  return text
    .replace(/^Tutor:\s*/i, "")
    .replace(/^AI:\s*/i, "")
    .replace(/^AI Visitor:\s*/i, "")
    .replace(/^Visitor:\s*/i, "")
    .replace(/^Chatbot:\s*/i, "")
    .trim();
}