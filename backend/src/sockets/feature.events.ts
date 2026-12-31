import { RoomSetFeaturesSchema } from "@lectureflow/shared";
import { AppError } from "../lib/errors.js";
import { featuresOf, pulseKindsOf, saveRoomDefaults } from "../services/features.js";
import { getLiveQuiz } from "../services/liveQuiz.js";
import { updateSettings } from "../services/rooms.js";
import { handle } from "./handler.js";
import { channels, type AppSocket } from "./types.js";

export function registerFeatureEvents(socket: AppSocket) {
  handle(
    socket,
    "room:setFeatures",
    { schema: RoomSetFeaturesSchema, role: "host", limit: { max: 30, seconds: 10 } },
    async ({ io, room, user }, change) => {
      // Nobody could end it any more, and its answers would be waiting.
      if (change.quiz === false) {
        const quiz = await getLiveQuiz(room.code);
        if (quiz && quiz.phase !== "finished") throw new AppError("QUIZ_RUNNING", 409);
      }
      const settings = await updateSettings(room.code, { features: change });
      const features = featuresOf(settings);
      // A guest has no account, and a super admin's choice in a foreign room is not their habit.
      if (user && user.id === room.ownerId) await saveRoomDefaults(user.id, settings);
      io.to(channels.all(room.code)).emit("room:features", { features, pulseKinds: pulseKindsOf(settings) });
      return {};
    },
  );
}
