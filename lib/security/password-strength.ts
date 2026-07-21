export type PasswordStrength = {
  score: 0 | 1 | 2 | 3 | 4;
  labelKey: "password.strength.empty" | "password.strength.weak" | "password.strength.fair" | "password.strength.good" | "password.strength.strong";
  percent: number;
  checks: Array<{ id: string; labelKey: string; passed: boolean }>;
};

const SCORE_LABELS = [
  "password.strength.empty",
  "password.strength.weak",
  "password.strength.fair",
  "password.strength.good",
  "password.strength.strong",
] as const;

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const value = password ?? "";
  const checks = [
    { id: "length", labelKey: "password.check.length", passed: value.length >= 10 },
    { id: "lower", labelKey: "password.check.lower", passed: /[a-z]/.test(value) },
    { id: "upper", labelKey: "password.check.upper", passed: /[A-Z]/.test(value) },
    { id: "digit", labelKey: "password.check.digit", passed: /\d/.test(value) },
    {
      id: "symbol",
      labelKey: "password.check.symbol",
      passed: /[^A-Za-z0-9]/.test(value),
    },
    { id: "long", labelKey: "password.check.long", passed: value.length >= 14 },
  ];

  const requiredPassed = checks.slice(0, 4).filter((item) => item.passed).length;
  const bonusPassed = checks.slice(4).filter((item) => item.passed).length;

  let score: PasswordStrength["score"] = 0;
  if (!value) score = 0;
  else if (requiredPassed <= 1) score = 1;
  else if (requiredPassed <= 2) score = 2;
  else if (requiredPassed === 3) score = 3;
  else score = bonusPassed > 0 ? 4 : 3;

  return {
    score,
    labelKey: SCORE_LABELS[score],
    percent: value ? Math.max(12, (score / 4) * 100) : 0,
    checks,
  };
}
