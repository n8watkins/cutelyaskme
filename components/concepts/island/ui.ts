// Shared looks for the landing page. White text only ever sits on pink-strong
// or on the night sky: the lighter pink fails contrast.
//
// Side padding is left to each button. Two paddings in one class list don't
// override each other, the wider one just wins.

const press = "outline-none transition duration-200 active:scale-[0.97] focus-visible:ring-4 disabled:opacity-60";

export const primary = `inline-flex min-h-14 items-center justify-center rounded-full bg-pink-strong text-lg font-extrabold text-white shadow-[0_14px_30px_rgba(201,58,115,0.35)] hover:brightness-110 focus-visible:ring-pink ${press}`;
const white = `inline-flex min-h-14 items-center justify-center rounded-full bg-white font-extrabold text-ink shadow-[0_10px_26px_rgba(58,37,48,0.12)] hover:bg-blush focus-visible:ring-pink ${press}`;
export const secondary = `${white} text-lg`;
export const half = `${white} px-3 text-base whitespace-nowrap`;
export const quiet = `inline-flex min-h-11 items-center justify-center rounded-full font-extrabold underline-offset-4 hover:underline focus-visible:ring-pink ${press}`;
export const chip = `inline-flex min-h-11 items-center justify-center rounded-full font-bold focus-visible:ring-pink ${press}`;

export const sheet = "rounded-[32px] bg-white/94 text-ink shadow-[0_24px_70px_rgba(58,37,48,0.22)] backdrop-blur-md";
/** Scrolled to, a field stays clear of the header, also in the little a keyboard leaves of a phone held sideways. */
export const field = "w-full scroll-mt-15 scroll-mb-4 rounded-2xl border-2 border-petal bg-white px-4 py-3 text-lg font-bold text-ink outline-none placeholder:font-semibold placeholder:text-muted focus:border-pink-strong";

export const display = "text-balance text-[clamp(2.5rem,12.4vw,3.2rem)] font-black leading-[0.98] tracking-[-0.035em] sm:text-6xl lg:text-[4.6rem]";
export const title = "text-balance text-[clamp(2rem,10.4vw,2.6rem)] font-black leading-[1.0] tracking-[-0.03em] sm:text-5xl lg:text-6xl";
export const lead = "text-pretty text-lg font-semibold leading-snug lg:text-xl lg:leading-snug";
/** For words with the island right behind them: a little light by day, a little shade at night. */
export const legible = "[text-shadow:0_0_3px_rgb(255_255_255/.7),0_0_18px_rgb(255_255_255/.8)] group-data-[tone=night]:[text-shadow:0_0_3px_rgb(20_27_77/.55),0_2px_16px_rgb(20_27_77/.6)]";

/** Every scene: content at the edges, the island in the middle on a phone; two columns on a desk. */
export const scene = "relative px-5 sm:px-8 lg:px-[6vw]";
/** The scroll between two scenes, when the camera flies and the words are out of the way. */
export const flight = "mb-[45svh]";
// Starts a little higher on a short screen, which leaves more of it to the island.
// Between two scenes it's faded, but not while someone is in it with the keyboard, unless to type.
const column = "flex flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[clamp(3.75rem,21svh-5rem,4.75rem)] has-[:focus-visible:not(:read-write)]:opacity-100!";
export const panel = `${column} min-h-svh`;
/** The last one leaves room for the footer, so the page ends on one whole picture. */
export const lastPanel = `${column} min-h-[calc(100svh-6rem)] sm:min-h-[calc(100svh-4.25rem)]`;
