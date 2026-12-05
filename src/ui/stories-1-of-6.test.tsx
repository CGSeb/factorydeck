// @vitest-environment happy-dom
import { SLICE_COUNT, testStorySlice } from './stories-slice.tsx';

await testStorySlice(1, SLICE_COUNT);
