import mongoose from 'mongoose'

// One document for the whole server; the key never leaves it.
const jellyfinConfigSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'jellyfin' },
    url: { type: String, required: true },
    apiKey: { type: String, required: true },
    userId: { type: String, required: true },
  },
  { timestamps: true }
)

export default mongoose.model('JellyfinConfig', jellyfinConfigSchema)
