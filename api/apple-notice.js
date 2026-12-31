import { handlers } from '../server/handlers.js';

// Apple's servers call this address when someone stops using Apple sign-in for Nadrah.
export const { notice: POST } = handlers();
