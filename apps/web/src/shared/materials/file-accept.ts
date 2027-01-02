import { bookExtensions } from "@pageloop/reader";

const book = [
  ...bookExtensions,
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/epub+zip",
  "text/plain",
].join(",");
const quiz = ".json,application/json";

export const fileAccept = { book, quiz, batch: `${book},${quiz}` };
