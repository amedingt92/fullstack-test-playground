const express = require("express");
const path = require("path");
const app = express();
const helloRoutes = require("./routes");
const userRoutes = require("./routes/users");
const setupSwagger = require("./swagger");

app.use(express.json());
app.use("/api", helloRoutes);
app.use("/api/users", userRoutes);
setupSwagger(app);

app.use("/api", (req, res) => res.status(404).json({
    error: "API route not found",
    code: "NOT_FOUND",
}));

// Serve static files from /public
app.use(express.static(path.join(__dirname, 'public')));  // Remove the ../

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, 'public/index.html'));  // Remove the ../
});

// Keep malformed JSON and otherwise unhandled API failures in the same safe format.
app.use((err, req, res, next) => {
    if (req.path !== "/api" && !req.path.startsWith("/api/")) return next(err);
    if (res.headersSent) return next(err);

    if (err.type === "entity.parse.failed") {
        console.error("Malformed JSON in API request", err.message);
        return res.status(400).json({ error: "Invalid JSON request body", code: "INVALID_JSON" });
    }
    if (err.type === "entity.too.large") {
        console.error("API request body exceeds the configured size limit", err.message);
        return res.status(413).json({ error: "Request body is too large", code: "PAYLOAD_TOO_LARGE" });
    }
    console.error("Unhandled API request error", err);
    return res.status(500).json({
        error: "Internal server error. Please try again later.",
        code: "INTERNAL_ERROR",
    });
});

module.exports = app;
