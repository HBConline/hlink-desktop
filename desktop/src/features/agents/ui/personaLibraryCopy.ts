export const personaLibraryCopy = {
  title: "我的智能体",
  description:
    "你为此应用选择的智能体。使用它们创建团队并启动智能体。",
  chooseFromCatalog: "从目录中选择",
  createNew: "新智能体",
  import: "导入快照",
  emptyTitle: "还没有智能体",
  emptyDescription:
    "从智能体目录中选择一个、创建你自己的，或导入一个以开始使用。",
  emptyImportHint:
    "或者将 .agent.json 或 .agent.png 快照拖放到此处以导入。",
} as const;

export const personaCatalogCopy = {
  title: "智能体目录",
  description: "浏览共享到此中继的智能体。",
  dialogTitle: "添加智能体",
  dialogDescription: "浏览共享到此中继的智能体。",
  emptyTitle: "一切就绪",
  emptyDescription: "智能体目录中的所有内容都已在“我的智能体”中。",
  emptyCatalogDescription: "共享的智能体将显示在此处。",
  emptyCatalogTitle: "没有正在共享的智能体",
  detailsAction: "查看详情",
  selectAction: "选择",
  deselectAction: "取消选择",
  selectedState: "已选择",
  availableState: "可用",
  detailSelectedTitle: "已选择加入“我的智能体”",
  detailSelectedDescription:
    "关闭此选项可将该智能体从此应用的团队和智能体创建中移除。",
  detailAvailableTitle: "在智能体目录中可用",
  detailAvailableDescription:
    "打开此选项可使该智能体可用于团队和智能体创建。",
  useAction: "添加智能体",
  addedAction: "已添加到“我的智能体”",
  teamEmptyState:
    "“我的智能体”中还没有智能体。请先创建一个或从智能体目录中选择一个。",
} as const;

export function getPersonaCatalogSelectionActionCopy(isActive: boolean) {
  return isActive
    ? personaCatalogCopy.deselectAction
    : personaCatalogCopy.selectAction;
}

export function getPersonaCatalogSelectionAriaLabel(
  displayName: string,
  isActive: boolean,
) {
  return `${isActive ? "取消选择" : "选择"} ${displayName}（在“我的智能体”中）`;
}

export function getPersonaCatalogDetailSelectionCopy(isActive: boolean) {
  return isActive
    ? {
        title: personaCatalogCopy.detailSelectedTitle,
        description: personaCatalogCopy.detailSelectedDescription,
      }
    : {
        title: personaCatalogCopy.detailAvailableTitle,
        description: personaCatalogCopy.detailAvailableDescription,
      };
}
