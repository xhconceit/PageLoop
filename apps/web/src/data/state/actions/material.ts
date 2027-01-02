import { createPracticeSession } from "@pageloop/quiz/practice";
import { recentMaterialId } from "../selectors";
import type { MaterialActions, StudySlice } from "../study-types";
import { changeQuiz } from "./quiz";

export const createMaterialActions: StudySlice<MaterialActions> = (set, get) => ({
  // 清单和学习记录核验成功后一次替换，旧窗口的临时状态不能跟随相同的资料编号。
  restoreLibrary: ({ materials, nextMaterialId }) =>
    set({
      materials,
      currentMaterialId: recentMaterialId({ materials }),
      nextMaterialId,
      lastRemovedId: null,
      practiceReturn: null,
      noteDrafts: {},
    }),
  // 只替换同一次读库中的原条目。迟到的请求不能恢复已移除的资料或覆盖后来的编辑。
  attachMaterial: (entry, material) =>
    set((state) => {
      const { materials } = state;
      const index = materials.indexOf(entry);
      if (index < 0 || entry.loaded() !== material) {
        return state;
      }
      return { materials: materials.with(index, material) };
    }),
  replaceBook: (book, options) => {
    const id = get().nextMaterialId;
    set(({ materials }) => ({
      currentMaterialId: id,
      nextMaterialId: id + 1,
      practiceReturn: null,
      materials: [
        {
          id,
          book,
          materialName: options?.name?.trim() || book.title,
          bookFileName: options?.fileName ?? "",
          quiz: options?.quiz ?? null,
          selectedSectionIndex: 0,
          practice: createPracticeSession(options?.quiz?.questions, book.sections[0]?.startLine),
          marks: {},
          notes: [],
        },
        ...materials,
      ],
    }));
    return id;
  },
  openMaterial: (id, source = "library") =>
    set((state) => {
      const { materials } = state;
      const index = materials.findIndex((item) => item.id === id);
      const selected = materials[index];
      const promote = source === "library" && index > 0;
      if (!selected || (!promote && id === state.currentMaterialId)) {
        return state;
      }
      return {
        currentMaterialId: id,
        materials: promote ? [selected, ...materials.toSpliced(index, 1)] : materials,
        practiceReturn: id === state.currentMaterialId ? state.practiceReturn : null,
      };
    }),
  removeMaterial: (id) =>
    set((state) => {
      const index = state.materials.findIndex((item) => item.id === id);
      if (index === -1) {
        return state;
      }
      const noteDrafts = { ...state.noteDrafts };
      delete noteDrafts[id];
      return {
        noteDrafts,
        materials: state.materials.toSpliced(index, 1),
        lastRemovedId: id,
        currentMaterialId: id === state.currentMaterialId ? null : state.currentMaterialId,
        practiceReturn: id === state.currentMaterialId ? null : state.practiceReturn,
      };
    }),
  replaceQuiz: (candidate, target) => set((state) => changeQuiz(state, candidate, target)),
});
