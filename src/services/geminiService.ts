import { GoogleGenAI, GenerateContentResponse, Type } from "@google/genai";

// Lazily initialize the AI client to avoid throwing an error on module load.
// This allows the app to render an error message if the key is missing.
let ai: GoogleGenAI | null = null;
const getAiClient = () => {
  if (!ai) {
    const API_KEY = process.env.API_KEY;
    if (!API_KEY) {
      // This error will be caught by the calling function in App.tsx
      throw new Error("API_KEY environment variable not set.");
    }
    ai = new GoogleGenAI({ apiKey: API_KEY });
  }
  return ai;
};

interface AnalysisResult {
    technique: string;
    comparison: string;
    findings: {
      lungsAndPleura: string;
      heartAndMediastinum: string;
      bonesAndSoftTissues: string;
    };
    impression: string;
    recommendations: string;
}

export const analyzeXRay = async (base64ImageData: string, mimeType: string): Promise<string> => {
  const imagePart = {
    inlineData: {
      mimeType: mimeType,
      data: base64ImageData,
    },
  };

  const prompt = `
    You are a highly skilled radiologist AI. Analyze the provided chest X-ray image and generate a comprehensive and precise diagnostic report.
    Your entire response MUST be a single, valid JSON object following the specified schema. Do not include any other text, markdown formatting, or explanations outside of the JSON object.

    The report must contain the following sections:
    1.  **technique**: Briefly describe the radiographic technique (e.g., "PA and lateral views of the chest.").
    2.  **comparison**: State if prior studies were available for comparison (e.g., "Compared to the study dated YYYY-MM-DD." or "No prior studies are available for comparison.").
    3.  **findings**: An object containing a systematic evaluation. Each key should contain a markdown list of observations.
        - **lungsAndPleura**: Detail on lung aeration, infiltrates, effusion, pneumothorax, etc.
        - **heartAndMediastinum**: Detail on cardiac size, silhouette, and mediastinal contours.
        - **bonesAndSoftTissues**: Detail on visible skeletal structures and soft tissues.
    4.  **impression**: A numbered list (using markdown, e.g., "1. Finding one.\\n2. Finding two.") summarizing the most critical conclusions. Use markdown bold syntax (**text**) for key medical terms.
    5.  **recommendations**: A bulleted list (using markdown) of suggested next steps, if any (e.g., "- Clinical correlation is advised.").
  `;

  const textPart = { text: prompt };
  const aiClient = getAiClient();

  const response: GenerateContentResponse = await aiClient.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: { parts: [imagePart, textPart] },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
            technique: { type: Type.STRING, description: "Radiographic technique used." },
            comparison: { type: Type.STRING, description: "Comparison with prior studies." },
            findings: {
                type: Type.OBJECT,
                properties: {
                    lungsAndPleura: { type: Type.STRING, description: "Findings related to lungs and pleura in a markdown list." },
                    heartAndMediastinum: { type: Type.STRING, description: "Findings related to the heart and mediastinum in a markdown list." },
                    bonesAndSoftTissues: { type: Type.STRING, description: "Findings related to bones and soft tissues in a markdown list." },
                },
                required: ["lungsAndPleura", "heartAndMediastinum", "bonesAndSoftTissues"],
            },
            impression: { type: Type.STRING, description: "The final conclusion or diagnosis as a numbered markdown list." },
            recommendations: { type: Type.STRING, description: "Suggested next steps as a markdown list." }
        },
        required: ["technique", "comparison", "findings", "impression", "recommendations"],
      }
    }
  });

  // Trim to remove potential markdown backticks for JSON
  const rawText = response.text.trim();
  const jsonText = rawText.replace(/^```json\n?/, '').replace(/```$/, '');
  
  return jsonText;
};

export const askFollowUp = async (
    question: string, 
    report: AnalysisResult
): Promise<{ text: string, sources: any[] }> => {
    const findingsText = `
**Lungs and Pleura:**
${report.findings.lungsAndPleura}

**Heart and Mediastinum:**
${report.findings.heartAndMediastinum}

**Bones and Soft Tissues:**
${report.findings.bonesAndSoftTissues}
    `.trim();

    const context = `
        You are an expert medical assistant. Your role is to answer follow-up questions based on the provided radiology report. 
        Analyze the report carefully. Provide a clear, accurate, and easy-to-understand answer to the user's question, grounding your response in the information from the report and reliable web sources.
        Structure your response using markdown. Use clear headings (like **Summary**), bold text for key terms, and lists where appropriate to enhance readability.

        **Radiology Report Context:**
        **Technique:** ${report.technique}
        **Comparison:** ${report.comparison}
        **Findings:**
${findingsText}
        **Impression:**
${report.impression}
        **Recommendations:**
${report.recommendations}
    `;

    const prompt = `${context}\n\n**User's Question:** ${question}`;
    const aiClient = getAiClient();
    
    const response = await aiClient.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
            tools: [{googleSearch: {}}],
        },
    });

    const text = response.text;
    const sources = response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map(chunk => chunk.web).filter(Boolean) || [];

    return { text, sources };
};