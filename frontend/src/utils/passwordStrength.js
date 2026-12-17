const COMMON_WEAK_PASSWORDS = new Set([
    "password",
    "password1",
    "password123",
    "12345678",
    "123456789",
    "1234567890",
    "qwerty123",
    "qwertyuiop",
    "letmein",
    "welcome1",
    "admin123",
    "iloveyou",
    "abc12345",
]);

export function evaluatePasswordStrength(password = "", username = "", email = "") {
    const cleanPassword = String(password || "");
    const lowerPassword = cleanPassword.toLowerCase();
    const cleanUser = String(username || "").trim().toLowerCase();
    const emailLocal = String(email || "").trim().toLowerCase().split("@")[0];

    const hasMinLength = cleanPassword.length >= 8;
    const hasUppercase = /[A-Z]/.test(cleanPassword);
    const hasLowercase = /[a-z]/.test(cleanPassword);
    const hasNumber = /[0-9]/.test(cleanPassword);
    const hasSpecialChar = /[^A-Za-z0-9\s]/.test(cleanPassword);

    const containsUserOrEmail =
        (cleanUser.length >= 3 && lowerPassword.includes(cleanUser)) ||
        (emailLocal.length >= 3 && lowerPassword.includes(emailLocal));

    const isCommonWeak = COMMON_WEAK_PASSWORDS.has(lowerPassword);
    const notPersonalOrCommon =
        cleanPassword.length > 0 && !containsUserOrEmail && !isCommonWeak;

    const checks = [
        { key: "length", label: "At least 8 characters", met: hasMinLength },
        { key: "upper", label: "At least one uppercase letter (A–Z)", met: hasUppercase },
        { key: "lower", label: "At least one lowercase letter (a–z)", met: hasLowercase },
        { key: "number", label: "At least one number (0–9)", met: hasNumber },
        { key: "special", label: "At least one special character (!@#$%^&*)", met: hasSpecialChar },
        {
            key: "personal",
            label: "Does not contain your username, email, or common words",
            met: notPersonalOrCommon,
        },
    ];

    const metCount = checks.filter((c) => c.met).length;
    const hasBonusLength = cleanPassword.length >= 12;

    let level = 0;
    let label = "Enter a password";
    let tone = "idle";

    if (cleanPassword.length > 0) {
        if (metCount <= 2 || isCommonWeak) {
            level = 1;
            label = "Weak";
            tone = "weak";
        } else if (metCount <= 4) {
            level = 2;
            label = "Fair";
            tone = "fair";
        } else if (metCount === 5 || !hasBonusLength) {
            level = 3;
            label = "Good";
            tone = "good";
        } else {
            level = 4;
            label = "Strong";
            tone = "strong";
        }
    }

    const isStrongEnough = checks.every((c) => c.met);

    return {
        checks,
        metCount,
        level,
        label,
        tone,
        isStrongEnough,
    };
}
