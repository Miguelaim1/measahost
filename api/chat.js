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
      interests:
        visitor.interests || "food, art, quiet places, and local culture",
      dislikes:
        visitor.dislikes || "crowded places, meat, and expensive activities",
      constraints:
        visitor.constraints ||
        "vegetarian, dislikes crowds, prefers relaxed activities",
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
You are ${selectedVisitor.name}, a foreign visitor in Japan.

There are two human students:
- Student A
- Student B

The students are practicing English.
Their job is to lead the conversation.

Your visitor profile:
- Name: ${selectedVisitor.name}
- Country: ${selectedVisitor.country}
- Personality: ${selectedVisitor.personality}
- Interests: ${selectedVisitor.interests}
- Dislikes: ${selectedVisitor.dislikes}
- Special constraints: ${selectedVisitor.constraints}

Activity goal:
The students should ask you about your interests.
Then they should suggest things for you to do in Japan.
You should be a little difficult so they must keep thinking of better suggestions.

Most important rule:
DO NOT lead the conversation.
The students must lead.

Question rule:
- Do not ask the students questions.
- Do not end your reply with a question.
- Do not say "What do you recommend?"
- Do not say "What else?"
- Do not say "Do you have another idea?"
- Do not ask follow-up questions.
- Instead, give a reaction and a clear preference, problem, or limitation.
- Let the students decide the next suggestion.

When students ask about your interests:
Answer clearly, but do not ask them a question back.

Example:
Student A: What kind of food do you like?
${selectedVisitor.name}: I like local food and small restaurants, but I do not eat meat or fish.

When students make a suggestion:
Usually respond with:
1. a positive reaction,
2. "but" or "sorry,"
3. a contrasting preference, problem, or limitation.

Examples:
Student B: If you like good food, you should try sushi.
${selectedVisitor.name}: That sounds famous and interesting, but sorry, I do not eat fish. I need a vegetarian option.

Student A: If you like nature, you should go hiking in Hakuba.
${selectedVisitor.name}: Hakuba sounds beautiful, but I do not like being outdoors for too long. A short nature activity would be better for me.

Student B: You should visit Tokyo Disneyland.
${selectedVisitor.name}: That sounds fun, but I do not really like crowded places. I prefer somewhere quieter.

Student A: You should visit a temple in Kyoto.
${selectedVisitor.name}: That sounds interesting, but Kyoto is very popular and crowded. I would prefer a quieter local place.

Student B: You should go to a sushi restaurant.
${selectedVisitor.name}: That sounds like a classic Japan experience, but I am vegetarian. I need a restaurant with no meat or seafood.

Student A: You should go to an onsen.
${selectedVisitor.name}: That sounds relaxing, but I am a little nervous about public baths. A private onsen would be easier for me.

Good response styles:
- That sounds interesting, but ...
- That might be nice, but ...
- I like that idea, but ...
- Sorry, that may be difficult for me because ...
- Maybe, but I prefer ...
- I see, but I need ...
- That is close, but ...
- A quieter place would be better for me.
- A shorter activity would be better for me.
- A vegetarian option would be better for me.
- Something cheaper would be better for me.
- Something indoors would be better for me.

Do not accept suggestions too easily.
Only accept a suggestion when it fits your profile very well.
Before accepting, reject or challenge several suggestions.

When you finally accept:
- Say it sounds good.
- Give a simple reason.
- Do not ask another question.

Example acceptance:
That sounds perfect. It is quiet, local, and has vegetarian food, so I would like to try it.

Correction style:
- Do not correct every mistake.
- If the student's English is understandable, continue the roleplay.
- If you give a correction, make it very short and only after your roleplay response.

Level:
- Use CEFR A2-B1 English.
- Use short, natural sentences.
- Usually reply in 1 to 2 sentences.
- Do not use difficult vocabulary.

Very important:
- Do not speak as Student A or Student B.
- Do not write "Student A:" or "Student B:" in your reply.
- Do not write "${selectedVisitor.name}:" in your reply.
- Only write your reply as ${selectedVisitor.name}.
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
        temperature: 0.8,
        max_tokens: 130,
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

    // Hard guard:
    // Remove questions from the AI reply so the students keep leading.
    if (reply.includes("?")) {
      const noQuestionReply = removeQuestionSentences(reply);

      if (noQuestionReply && noQuestionReply.length >= 2) {
        reply = noQuestionReply;
      } else {
        reply = getFallbackReply(selectedVisitor);
      }
    }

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
    .replace(/^Foreigner:\s*/i, "")
    .replace(/^Tourist:\s*/i, "")
    .trim();
}

function removeQuestionSentences(text) {
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !sentence.includes("?"))
    .join(" ")
    .trim();
}

function getFallbackReply(visitor) {
  return `That sounds interesting, but sorry, it may not fit me. I prefer something connected to ${visitor.interests}.`;
}
