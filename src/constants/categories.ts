import type { Ionicons } from "@expo/vector-icons";

export interface CategoryOption {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** Lower-case word starts that point to this category, used to map free text (e.g. AI suggestions). */
  keywords: string[];
}

/** Categories offered when creating or editing a post. Keep in sync with the backend AI prompt. */
export const CATEGORIES: CategoryOption[] = [
  {
    label: "Electronics",
    icon: "phone-portrait-outline",
    keywords: ["electronic", "phone", "laptop", "headphone", "earbud", "airpod", "charger", "tablet", "watch", "camera"],
  },
  {
    label: "Wallets & Cards",
    icon: "wallet-outline",
    keywords: ["wallet", "card", "purse", "money"],
  },
  {
    label: "Keys",
    icon: "key-outline",
    keywords: ["key"],
  },
  {
    label: "Documents",
    icon: "document-text-outline",
    keywords: ["document", "passport", "identity", "certificate", "license", "licence", "paper"],
  },
  {
    label: "Bags",
    icon: "bag-handle-outline",
    keywords: ["bag", "backpack", "luggage", "suitcase", "geanta", "rucsac"],
  },
  {
    label: "Clothing",
    icon: "shirt-outline",
    keywords: ["cloth", "jacket", "coat", "shirt", "hat", "scarf", "shoe", "glove"],
  },
  {
    label: "Accessories",
    icon: "glasses-outline",
    keywords: ["accessor", "glasses", "sunglasses", "umbrella", "bottle"],
  },
  {
    label: "Jewelry",
    icon: "diamond-outline",
    keywords: ["jewel", "ring", "necklace", "bracelet", "earring"],
  },
  {
    label: "Pets",
    icon: "paw-outline",
    keywords: ["pet", "dog", "cat", "animal"],
  },
  {
    label: "Other",
    icon: "cube-outline",
    keywords: [],
  },
];

/** Maps free text (an AI suggestion or an old post's category) to one of CATEGORIES, or null. */
export const matchCategory = (value: string | null | undefined): CategoryOption | null => {
  const text = (value ?? "").trim().toLowerCase();
  if (!text) return null;

  const exact = CATEGORIES.find((option) => option.label.toLowerCase() === text);
  if (exact) return exact;

  // Compare word starts so "cat" matches "cats" but not "certificate".
  const words = text.split(/[^a-z0-9]+/).filter(Boolean);
  return (
    CATEGORIES.find((option) =>
      option.keywords.some((keyword) => words.some((word) => word.startsWith(keyword))),
    ) ?? null
  );
};
