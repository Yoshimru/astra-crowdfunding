const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const multer = require("multer");
const AppError = require("../errors/AppError");

const imageDirectory = path.resolve(__dirname, "../../public/uploads");
const imageTypes = {
  "image/jpeg": { extension: "jpg", matches: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  "image/png": { extension: "png", matches: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/webp": { extension: "webp", matches: (buffer) => buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" },
};

const parseImageUploads = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, fieldSize: 64 * 1024, files: 2, fields: 80, parts: 84 },
  fileFilter(_req, file, callback) {
    if (!imageTypes[file.mimetype]) {
      return callback(new AppError("Загрузите изображение в формате JPG, PNG или WebP (до 5 МБ).", 422, "INVALID_IMAGE_TYPE"));
    }
    return callback(null, true);
  },
}).any();

function assertImageFile(file) {
  const imageType = imageTypes[file.mimetype];
  if (!imageType || !imageType.matches(file.buffer)) {
    throw new AppError("Файл не является корректным изображением JPG, PNG или WebP.", 422, "INVALID_IMAGE_CONTENT");
  }
  return imageType;
}

async function storeImage(file) {
  const imageType = assertImageFile(file);
  await fs.mkdir(imageDirectory, { recursive: true });
  const filename = `${crypto.randomUUID()}.${imageType.extension}`;
  await fs.writeFile(path.join(imageDirectory, filename), file.buffer, { flag: "wx" });
  return { filename, url: `/uploads/${filename}` };
}

async function removeImage(filename) {
  if (!/^[\da-f-]+\.(?:jpg|png|webp)$/i.test(filename)) return;
  await fs.rm(path.join(imageDirectory, filename), { force: true });
}

module.exports = { assertImageFile, parseImageUploads, removeImage, storeImage };
