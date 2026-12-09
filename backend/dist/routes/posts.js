"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const mongoose_1 = __importDefault(require("mongoose"));
const Post_1 = __importDefault(require("../models/Post"));
const User_1 = __importDefault(require("../models/User"));
const auth_1 = require("../middleware/auth");
const notifications_1 = require("../services/notifications");
const itemAnalysis_1 = require("../services/itemAnalysis");
const postMatches_1 = require("../services/postMatches");
const router = (0, express_1.Router)();
// CREATE POST - Create new post
router.post("/", auth_1.verifyToken, async (req, res) => {
    try {
        const { title, description, category, location, latitude, longitude, status, date, ownerName, phoneNumber, imageUri, aiAnalysis, } = req.body;
        // Validate input
        if (!title || !description || !category || !location || !status) {
            return res.status(400).json({
                error: "Missing required fields",
            });
        }
        // Create new post
        const post = new Post_1.default({
            userId: req.userId,
            title,
            description,
            category,
            location,
            latitude,
            longitude,
            status,
            date,
            ownerName,
            phoneNumber,
            imageUri,
            aiAnalysis: aiAnalysis || null,
        });
        await post.save();
        // Notify other users that a new post was published.
        const otherUsers = await User_1.default.find({
            _id: { $ne: req.userId },
            expoPushToken: { $ne: null },
        }).select("expoPushToken");
        await (0, notifications_1.sendPushToMany)(otherUsers
            .map((user) => user.expoPushToken)
            .filter((token) => Boolean(token)), `New ${status} item reported`, `${title} was posted in ${location}`, {
            type: "post-created",
            postId: post._id.toString(),
            status,
        });
        // Look for matching Lost/Found posts in the background so the response is not delayed.
        void (0, postMatches_1.notifyMatchesForNewPost)(post.toObject());
        return res.status(201).json({
            message: "Post created successfully",
            post: {
                id: post._id,
                ...post.toObject(),
            },
        });
    }
    catch (error) {
        console.error("Post creation error:", error);
        const message = error instanceof Error ? error.message : "Failed to create post";
        return res.status(500).json({ error: message });
    }
});
// ANALYZE IMAGE - Inspect an uploaded image and return structured AI metadata.
router.post("/analyze-image", auth_1.verifyToken, async (req, res) => {
    try {
        const { imageUri, title, category, status, location, description } = req.body;
        if (!imageUri || typeof imageUri !== "string") {
            return res.status(400).json({ error: "Image URI is required" });
        }
        const result = await (0, itemAnalysis_1.analyzeItemImage)(imageUri, {
            title,
            category,
            status,
            location,
            description,
        });
        return res.status(200).json(result);
    }
    catch (error) {
        console.error("AI analysis error:", error);
        const message = error instanceof Error ? error.message : "Failed to analyze image";
        return res.status(500).json({ error: message });
    }
});
// GET ALL POSTS
router.get("/", async (req, res) => {
    try {
        const { status, category, title, date, location, includeResolved } = req.query;
        let query = {};
        // Returned items are hidden from public lists unless explicitly requested.
        if (includeResolved !== "true") {
            query.isResolved = { $ne: true };
        }
        if (status) {
            query.status = status;
        }
        if (category) {
            query.category = { $regex: String(category), $options: "i" };
        }
        if (title) {
            query.title = { $regex: String(title), $options: "i" };
        }
        if (date) {
            query.date = { $regex: String(date), $options: "i" };
        }
        if (location) {
            query.location = { $regex: String(location), $options: "i" };
        }
        const posts = await Post_1.default.find(query)
            .populate("userId", "displayName phone profileImage")
            .sort({ createdAt: -1 });
        return res.status(200).json({
            posts: posts.map((post) => ({
                id: post._id,
                ...post.toObject(),
            })),
        });
    }
    catch (error) {
        console.error("Posts fetch error:", error);
        return res.status(500).json({ error: "Failed to fetch posts" });
    }
});
// GET STATS - How many items are active and how many were returned to their owners.
router.get("/stats", async (_req, res) => {
    try {
        const [returned, active] = await Promise.all([
            Post_1.default.countDocuments({ isResolved: true }),
            Post_1.default.countDocuments({ isResolved: { $ne: true } }),
        ]);
        return res.status(200).json({ returned, active });
    }
    catch (error) {
        console.error("Post stats error:", error);
        return res.status(500).json({ error: "Failed to load stats" });
    }
});
// GET USER POSTS (includes returned items so the owner can still see them)
router.get("/user/:userId", async (req, res) => {
    try {
        const { userId } = req.params;
        const posts = await Post_1.default.find({ userId })
            .sort({ createdAt: -1 });
        return res.status(200).json({
            posts: posts.map((post) => ({
                id: post._id,
                ...post.toObject(),
            })),
        });
    }
    catch (error) {
        console.error("User posts fetch error:", error);
        return res.status(500).json({ error: "Failed to fetch user posts" });
    }
});
// GET SINGLE POST
router.get("/posts/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const post = await Post_1.default.findById(id).populate("userId", "displayName phone profileImage");
        if (!post) {
            return res.status(404).json({ error: "Post not found" });
        }
        return res.status(200).json({
            post: {
                id: post._id,
                ...post.toObject(),
            },
        });
    }
    catch (error) {
        console.error("Post fetch error:", error);
        return res.status(500).json({ error: "Failed to fetch post" });
    }
});
// GET POSSIBLE MATCHES - Opposite-status posts that look like the same object.
router.get("/posts/:id/matches", auth_1.verifyToken, async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose_1.default.isValidObjectId(id)) {
            return res.status(404).json({ error: "Post not found" });
        }
        const post = await Post_1.default.findById(id).select("-imageUri").lean();
        if (!post) {
            return res.status(404).json({ error: "Post not found" });
        }
        const matches = await (0, postMatches_1.findMatchesForPostWithDetails)(post);
        return res.status(200).json({ matches });
    }
    catch (error) {
        console.error("Post matches error:", error);
        return res.status(500).json({ error: "Failed to find matches" });
    }
});
// MARK AS RETURNED - Owner marks the item as back with its owner (or undoes it).
router.put("/posts/:id/resolve", auth_1.verifyToken, async (req, res) => {
    try {
        const { id } = req.params;
        const resolved = req.body?.resolved !== false;
        if (!mongoose_1.default.isValidObjectId(id)) {
            return res.status(404).json({ error: "Post not found" });
        }
        const post = await Post_1.default.findById(id).select("userId");
        if (!post) {
            return res.status(404).json({ error: "Post not found" });
        }
        if (post.userId.toString() !== req.userId) {
            return res.status(403).json({ error: "Only the author can change this post" });
        }
        const updatedPost = await Post_1.default.findByIdAndUpdate(id, { isResolved: resolved, resolvedAt: resolved ? new Date() : null }, { new: true });
        return res.status(200).json({
            message: resolved ? "Post marked as returned" : "Post marked as active",
            post: {
                id: updatedPost?._id,
                ...updatedPost?.toObject(),
            },
        });
    }
    catch (error) {
        console.error("Post resolve error:", error);
        return res.status(500).json({ error: "Failed to update post" });
    }
});
// UPDATE POST
router.put("/posts/:id", auth_1.verifyToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, category, location, latitude, longitude, status, date, ownerName, phoneNumber, imageUri, aiAnalysis, } = req.body;
        // Find post and check ownership
        const post = await Post_1.default.findById(id);
        if (!post) {
            return res.status(404).json({ error: "Post not found" });
        }
        if (post.userId.toString() !== req.userId) {
            return res.status(403).json({ error: "Not authorized to update this post" });
        }
        // Update post
        const updatedPost = await Post_1.default.findByIdAndUpdate(id, {
            title: title || post.title,
            description: description || post.description,
            category: category || post.category,
            location: location || post.location,
            latitude: latitude ?? post.latitude,
            longitude: longitude ?? post.longitude,
            status: status || post.status,
            date: date || post.date,
            ownerName: ownerName || post.ownerName,
            phoneNumber: phoneNumber || post.phoneNumber,
            imageUri: imageUri || post.imageUri,
            aiAnalysis: aiAnalysis ?? post.aiAnalysis ?? null,
        }, { new: true, runValidators: true });
        return res.status(200).json({
            message: "Post updated successfully",
            post: {
                id: updatedPost?._id,
                ...updatedPost?.toObject(),
            },
        });
    }
    catch (error) {
        console.error("Post update error:", error);
        return res.status(500).json({ error: "Failed to update post" });
    }
});
// DELETE POST
router.delete("/posts/:id", auth_1.verifyToken, async (req, res) => {
    try {
        const { id } = req.params;
        const post = await Post_1.default.findById(id);
        if (!post) {
            return res.status(404).json({ error: "Post not found" });
        }
        if (post.userId.toString() !== req.userId) {
            return res.status(403).json({ error: "Not authorized to delete this post" });
        }
        await Post_1.default.findByIdAndDelete(id);
        return res.status(200).json({
            message: "Post deleted successfully",
        });
    }
    catch (error) {
        console.error("Post delete error:", error);
        return res.status(500).json({ error: "Failed to delete post" });
    }
});
exports.default = router;
//# sourceMappingURL=posts.js.map