import { shallowRef } from 'vue'

// The local file being played: { item, episodes, episode, onSaved }; App.vue shows it in a LocalPlayer.
export const localPlaying = shallowRef(null)
export const playLocal = (session) => { localPlaying.value = session }
