/// <reference types="vite/client" />
declare module 'virtual:postcard-media' {
  const available: { piano: boolean; movie: boolean };
  export const movieSrc: string;
  export default available;
}
