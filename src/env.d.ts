/// <reference types="vite/client" />

declare module 'virtual:prompts' {
  import type { PublicPrompt } from '../shared/types';
  const prompts: PublicPrompt[];
  export default prompts;
}
