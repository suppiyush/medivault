/**
 * Curated nutrition-guideline corpus used for RAG grounding of the AI Advisor
 * and diet chat. Each entry is a small, self-contained chunk that gets embedded
 * and retrieved by similarity. Sources are general public-health guidance
 * (WHO healthy-diet fact sheets, ICMR-NIN Dietary Guidelines for Indians).
 *
 * These are paraphrased general guidelines, NOT individual medical advice.
 */
export interface GuidelineChunk {
  id: string;
  title: string;
  text: string;
}

export const GUIDELINES: GuidelineChunk[] = [
  {
    id: "who-healthy-diet",
    title: "WHO — Healthy diet basics",
    text: "WHO healthy diet: eat at least 400 g (five portions) of fruit and vegetables per day. Keep free sugars under 10% of total energy intake (ideally under 5%). Keep total fat under 30% of energy, saturated fat under 10%, and trans fats under 1%; prefer unsaturated fats (vegetable oils, nuts, fish). Keep salt under 5 g per day and use iodised salt. Favour whole grains over refined grains.",
  },
  {
    id: "icmr-balanced-plate",
    title: "ICMR-NIN — Balanced Indian plate",
    text: "ICMR-NIN Dietary Guidelines for Indians recommend a balanced diet from multiple food groups: cereals and millets, pulses and legumes (dal, rajma, chana), plenty of vegetables and fruit, milk/curd, and small amounts of nuts and healthy oils. Use a variety of whole grains and millets (jowar, bajra, ragi). Limit deep-fried foods, sugary drinks, and ultra-processed snacks. Drink adequate water.",
  },
  {
    id: "icmr-salt-sugar-fat",
    title: "ICMR-NIN — Limit salt, sugar, oil",
    text: "Restrict added sugar and salt. Limit visible fat/oil to roughly 20–30 g per day for adults and rotate cooking oils. Reduce intake of papad, pickles, namkeen, bakery items, and packaged foods high in sodium. Replace refined cereals (maida, white rice in large amounts) with whole grains to improve fibre intake and blood-sugar control.",
  },
  {
    id: "iron-deficiency-anaemia",
    title: "Iron deficiency anaemia — dietary guidance",
    text: "For iron deficiency anaemia, include iron-rich foods: green leafy vegetables (palak, methi), legumes (dal, rajma, chana), jaggery, dates, sesame and pumpkin seeds, and amaranth. Pair iron-rich meals with vitamin C sources (amla, lemon, citrus, guava) to boost absorption. Avoid tea and coffee within an hour of meals because tannins reduce iron absorption. Space dairy/calcium away from iron-rich meals.",
  },
  {
    id: "dyslipidaemia-cholesterol",
    title: "High cholesterol / dyslipidaemia — dietary guidance",
    text: "To lower LDL cholesterol, increase soluble fibre from oats, barley, legumes, fruits and vegetables, and bhindi (okra). Choose unsaturated fats (mustard, groundnut, olive oils, nuts, fatty fish); reduce saturated fat (ghee, butter, full-fat dairy, fried foods) and avoid trans fats from reused oil and bakery products. Reduce refined carbohydrates and added sugar to lower triglycerides.",
  },
  {
    id: "prediabetes-glucose",
    title: "Pre-diabetes / blood sugar — dietary guidance",
    text: "For impaired fasting glucose or pre-diabetes, prefer low-glycaemic whole grains and millets over white rice and maida, eat pulses and vegetables with each meal for fibre, and avoid sugary drinks, sweets, and refined snacks. Distribute carbohydrates across the day, combine carbs with protein/fibre, and maintain regular physical activity. Modest weight loss markedly reduces progression to diabetes.",
  },
  {
    id: "hypertension-bp",
    title: "High blood pressure — dietary guidance",
    text: "For raised blood pressure, follow a DASH-style pattern: more fruits, vegetables, whole grains, and low-fat dairy; reduce salt to under 5 g/day by cutting pickles, papad, namkeen, and processed foods. Increase potassium-rich foods (banana, citrus, leafy greens, coconut water) unless kidney disease restricts it. Limit alcohol and avoid excess caffeine.",
  },
  {
    id: "thyroid-nutrition",
    title: "Thyroid health — dietary notes",
    text: "For thyroid health, use iodised salt to meet iodine needs. Adequate selenium (eggs, legumes) and zinc support thyroid function. There is no need to avoid normal amounts of cooked cruciferous vegetables. Anyone on thyroid medication should take it on an empty stomach and separate it from calcium or iron supplements by a few hours.",
  },
];
