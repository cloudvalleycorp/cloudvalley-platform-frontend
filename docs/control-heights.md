# Alturas de 44 px: clasificación antes de migrar

Cada `h-11` y `min-h-11` de `src/` (sin pruebas), clasificado por el elemento que lo usa. No se migró nada.

El lint informaba 311 (195 `min-h-11` y 116 `h-11`) porque solo mira atributos de clase y llamadas como `cn`. Las otras 17 están en constantes de clases y en propiedades como la acción de `EmptyState`.

Método: lectura del árbol de TypeScript (elemento, atributos y contenedores). Un elemento cuenta como exclusivamente móvil si él o un contenedor del mismo archivo se oculta con `sm:`, `md:`, `lg:` o `xl:hidden`.

## Resumen

| Categoría | Destino | `min-h-11` | `h-11` | Total |
|---|---|---:|---:|---:|
| Botones y acciones | Componente `Button`: 36 px visual y área táctil | 163 | 29 | 192 |
| Botones de ícono | `IconButton`: 32 o 36 px visual y área táctil | 2 | 9 | 11 |
| Inputs y selects | `--btn-h-md` en escritorio y `--control-h-touch` con puntero grueso | 11 | 77 | 88 |
| Ítems de nav y de lista | 40 px visual y área táctil | 16 | 0 | 16 |
| Barras o controles exclusivamente móviles | `--control-h-touch` | 2 | 0 | 2 |
| Otros | Decidir caso por caso | 14 | 5 | 19 |
| **Total** | | **208** | **120** | **328** |

## Botones y acciones (192)

| Archivo | `min-h-11` | `h-11` | Total | Elementos (líneas) |
|---|---:|---:|---:|---|
| `src/components/ingest/WorkbookConnectFlow.tsx` | 16 | 0 | 16 | Button (102, 151, 171, 175, 177, 180, 184, 455, 468, 481, 484, 553, 554, 700, 704, 708) |
| `src/components/sources/GoogleTargetCard.tsx` | 16 | 0 | 16 | Button (23, 66, 81, 171, 176, 179, 188, 189, 197, 204, 211, 219, 230, 262, 264, 266) |
| `src/components/ingest/ReviewStep.tsx` | 15 | 0 | 15 | Button (262, 266, 286, 399, 713, 727, 752, 908, 913, 925, 1018, 1084, 1104, 1107, 1149) |
| `src/pages/Sources.tsx` | 7 | 0 | 7 | Button (340, 344, 378, 390, 517, 518, 534) |
| `src/pages/FundInvitation.tsx` | 0 | 6 | 6 | Button (221, 235, 244, 330, 333, 338) |
| `src/components/ingest/UndoImportDialog.tsx` | 5 | 0 | 5 | Button (176, 180, 186, 190, 199) |
| `src/components/onboarding/FundOwnerOnboarding.tsx` | 2 | 3 | 5 | Button (200, 218, 253, 264, 297) |
| `src/components/sources/OtherCards.tsx` | 5 | 0 | 5 | Button (75, 76, 77, 136, 140) |
| `src/components/ingest/SummaryStep.tsx` | 4 | 0 | 4 | Button (107, 110, 208, 214) |
| `src/components/metrics/RecordHistoryDialog.tsx` | 4 | 0 | 4 | Button (146, 185, 198, 207) |
| `src/components/MyOrganization.tsx` | 4 | 0 | 4 | Button (163, 695, 801); button (651) |
| `src/components/onboarding/CreateOwnOrganization.tsx` | 3 | 1 | 4 | Button (138, 138, 157, 164) |
| `src/components/onboarding/OwnerOnboarding.tsx` | 1 | 3 | 4 | Button (277, 340, 357); button (308) |
| `src/components/sources/ReviewSheet.tsx` | 4 | 0 | 4 | Button (88, 89, 93, 96) |
| `src/pages/Onboarding.tsx` | 0 | 4 | 4 | Button (46, 234, 238, 265) |
| `src/pages/Register.tsx` | 0 | 4 | 4 | Button (184, 193, 202, 287) |
| `src/components/legal/RejectInvitation.tsx` | 3 | 0 | 3 | Button (54, 68, 71) |
| `src/components/metrics/InputsPanel.tsx` | 3 | 0 | 3 | Button (542); button (554, 617) |
| `src/components/metrics/MetricsExplorerTab.tsx` | 3 | 0 | 3 | Button (407, 413); button (434) |
| `src/components/metrics/MetricsOverviewTab.tsx` | 3 | 0 | 3 | Button (382, 517, 565) |
| `src/components/NoMembershipScreen.tsx` | 0 | 3 | 3 | Button (335, 391, 397) |
| `src/components/plan/PlanAccessBanner.tsx` | 3 | 0 | 3 | Button (62, 67, 81) |
| `src/components/plan/ReadOnlyNotice.tsx` | 3 | 0 | 3 | Button (42, 47, 54) |
| `src/components/profile/ProfileErrorState.tsx` | 3 | 0 | 3 | EmptyState (action) (57, 57); EmptyState (secondaryAction) (58) |
| `src/components/roadmap/AddRoadmapTaskDialog.tsx` | 3 | 0 | 3 | Button (137, 151, 174) |
| `src/components/sources/GooglePickerDialog.tsx` | 3 | 0 | 3 | Button (130, 148, 155) |
| `src/components/sources/SourcesHistory.tsx` | 3 | 0 | 3 | Button (84, 104, 118) |
| `src/pages/ReportEditor.tsx` | 3 | 0 | 3 | Button (941, 1361, 1374) |
| `src/components/admin/AdminSuppressionsCard.tsx` | 2 | 0 | 2 | Button (99, 135) |
| `src/components/ai/PlatformAgentPanel.tsx` | 2 | 0 | 2 | Button (843, 1162) |
| `src/components/ingest/NewMetricDialog.tsx` | 2 | 0 | 2 | Button (97, 107) |
| `src/components/IntegrationsSection.tsx` | 2 | 0 | 2 | Button (164); button (206) |
| `src/components/legal/LegalGate.tsx` | 0 | 2 | 2 | Button (81, 202) |
| `src/components/metrics/MetricsManager.tsx` | 2 | 0 | 2 | Button (178); button (204) |
| `src/components/onboarding/MemberWelcomeCard.tsx` | 2 | 0 | 2 | Button (110, 113) |
| `src/components/profile/OrganizationProfileView.tsx` | 2 | 0 | 2 | button (35); a (51) |
| `src/components/sources/ScheduleDialog.tsx` | 2 | 0 | 2 | Button (93, 98) |
| `src/pages/InvestorPortfolio.tsx` | 2 | 0 | 2 | EmptyState (action) (213); Link (221) |
| `src/pages/InvestorTasks.tsx` | 2 | 0 | 2 | button (144, 208) |
| `src/pages/Login.tsx` | 0 | 2 | 2 | Button (168, 201) |
| `src/components/admin/AdminPublicLinks.tsx` | 1 | 0 | 1 | EmptyState (action) (65) |
| `src/components/admin/TurnstileWidget.tsx` | 1 | 0 | 1 | button (56) |
| `src/components/CaptchaChallenge.tsx` | 1 | 0 | 1 | Button (31) |
| `src/components/connections/FundProfilePanel.tsx` | 1 | 0 | 1 | Link (115) |
| `src/components/dashboard/CompleteSettingsCard.tsx` | 1 | 0 | 1 | Button (45) |
| `src/components/dashboard/FirstUseGuide.tsx` | 1 | 0 | 1 | Button (71) |
| `src/components/investor/GlobalSearch.tsx` | 1 | 0 | 1 | button (169) |
| `src/components/investor/StartupProfileOverview.tsx` | 1 | 0 | 1 | a (29) |
| `src/components/legal/LegalParts.tsx` | 1 | 0 | 1 | Button (135) |
| `src/components/legal/MarketingConsentSection.tsx` | 1 | 0 | 1 | Button (58) |
| `src/components/legal/RestoreAccountScreen.tsx` | 0 | 1 | 1 | Button (40) |
| `src/components/LoadError.tsx` | 1 | 0 | 1 | EmptyState (action) (35) |
| `src/components/metrics/AnnualGrid.tsx` | 1 | 0 | 1 | Button (353) |
| `src/components/metrics/MetricCoverageReviewDialog.tsx` | 1 | 0 | 1 | Button (215) |
| `src/components/metrics/MetricPropertyPanel.tsx` | 1 | 0 | 1 | Button (455) |
| `src/components/metrics/MetricsDataSourcesTab.tsx` | 1 | 0 | 1 | Button (152) |
| `src/components/metrics/MissingInputsNotice.tsx` | 1 | 0 | 1 | Button (17) |
| `src/components/onboarding/FundOnboardingRow.tsx` | 1 | 0 | 1 | Button (35) |
| `src/components/plan/PremiumValue.tsx` | 1 | 0 | 1 | AccordionTrigger (167) |
| `src/components/PremiumLockedNotice.tsx` | 1 | 0 | 1 | Link (25) |
| `src/components/roadmap/RoadmapTaskList.tsx` | 1 | 0 | 1 | button (207) |
| `src/components/TeamPermissionsPanel.tsx` | 1 | 0 | 1 | Button (95) |
| `src/pages/Connections.tsx` | 1 | 0 | 1 | CollapsibleTrigger (717) |
| `src/pages/Metrics.tsx` | 1 | 0 | 1 | Button (100) |
| `src/pages/Reporting.tsx` | 1 | 0 | 1 | Button (340) |

## Botones de ícono (11)

| Archivo | `min-h-11` | `h-11` | Total | Elementos (líneas) |
|---|---:|---:|---:|---|
| `src/components/metrics/InputsPanel.tsx` | 0 | 3 | 3 | button (376, 564, 648) |
| `src/components/roadmap/RoadmapTaskList.tsx` | 1 | 2 | 3 | Button (123, 131); button (140) |
| `src/components/metrics/AnnualGrid.tsx` | 0 | 2 | 2 | button (334, 342) |
| `src/pages/InvestorTasks.tsx` | 0 | 2 | 2 | Button (237, 245) |
| `src/components/sources/OtherCards.tsx` | 1 | 0 | 1 | Button (28) |

## Inputs y selects (88)

| Archivo | `min-h-11` | `h-11` | Total | Elementos (líneas) |
|---|---:|---:|---:|---|
| `src/components/admin/AdminSignupLinks.tsx` | 0 | 13 | 13 | SELECT → select (40); Input (230, 241, 244, 259, 265, 268, 281, 285, 290, 296, 328, 363) |
| `src/components/admin/PlanSourceFields.tsx` | 0 | 5 | 5 | SelectTrigger (49, 59, 71); Input (80, 90) |
| `src/components/admin/FundPlanPanel.tsx` | 0 | 4 | 4 | Input (215, 223, 244, 248) |
| `src/components/admin/PlatformSettingsCards.tsx` | 0 | 4 | 4 | Input (112, 177, 264, 275) |
| `src/components/admin/AdminLegalCard.tsx` | 0 | 3 | 3 | SelectTrigger (162); Input (178, 181) |
| `src/components/admin/AdminSignupBlocks.tsx` | 0 | 3 | 3 | select (160); Input (171, 316) |
| `src/components/admin/CompanyCreditOverride.tsx` | 0 | 3 | 3 | Input (106, 123); SelectTrigger (110) |
| `src/components/admin/InvitationSettingsCard.tsx` | 0 | 3 | 3 | Input (96, 99, 102) |
| `src/components/onboarding/FundOwnerOnboarding.tsx` | 0 | 3 | 3 | Input (182, 191, 194) |
| `src/pages/AdminFunds.tsx` | 0 | 3 | 3 | Input (532, 544); SelectTrigger (536) |
| `src/components/admin/AdminSuppressionsCard.tsx` | 0 | 2 | 2 | Input (96, 162) |
| `src/components/connections/CohortPicker.tsx` | 0 | 2 | 2 | SELECT_CLASS → select (13); Input (103) |
| `src/components/connections/FundCohortsDialog.tsx` | 0 | 2 | 2 | Input (120, 159) |
| `src/components/ingest/ReviewStep.tsx` | 2 | 0 | 2 | SELECT_CLASS → select, input (56); input (302) |
| `src/components/metrics/InputsPanel.tsx` | 1 | 1 | 2 | Input (430, 507) |
| `src/components/onboarding/OwnerOnboarding.tsx` | 0 | 2 | 2 | SELECT_CLASS → select (45); Input (249) |
| `src/components/sources/GooglePickerDialog.tsx` | 2 | 0 | 2 | SELECT → select (15); input (140) |
| `src/pages/FundInvitation.tsx` | 0 | 2 | 2 | Input (288, 310) |
| `src/pages/Register.tsx` | 0 | 2 | 2 | Input (236, 254) |
| `src/components/admin/AdminFundsPlansBlock.tsx` | 0 | 1 | 1 | select (199) |
| `src/components/admin/AdminPublicLinks.tsx` | 0 | 1 | 1 | Input (142) |
| `src/components/admin/AiCreditsPlansCard.tsx` | 0 | 1 | 1 | Input (156) |
| `src/components/admin/FundInvitationsAdmin.tsx` | 0 | 1 | 1 | Input (129) |
| `src/components/CompleteProfileScreen.tsx` | 0 | 1 | 1 | Input (82) |
| `src/components/connections/ConnectionCohort.tsx` | 0 | 1 | 1 | SELECT_CLASS → select (13) |
| `src/components/ingest/MetricPicker.tsx` | 1 | 0 | 1 | SELECT_CLASS → select, button role=combobox (10) |
| `src/components/ingest/NewMetricDialog.tsx` | 1 | 0 | 1 | SELECT_CLASS → select (29) |
| `src/components/ingest/WorkbookConnectFlow.tsx` | 1 | 0 | 1 | SELECT_CLASS → input, select (22) |
| `src/components/investor/CohortFilterSelect.tsx` | 0 | 1 | 1 | SelectTrigger (20) |
| `src/components/investor/SegmentFilterSelect.tsx` | 0 | 1 | 1 | SelectTrigger (20) |
| `src/components/legal/LegalGate.tsx` | 0 | 1 | 1 | Input (181) |
| `src/components/metrics/ClosedListField.tsx` | 0 | 1 | 1 | select (42) |
| `src/components/metrics/MetricsManager.tsx` | 0 | 1 | 1 | SelectTrigger (164) |
| `src/components/MyOrganization.tsx` | 0 | 1 | 1 | SelectTrigger (742) |
| `src/components/NoMembershipScreen.tsx` | 0 | 1 | 1 | Input (332) |
| `src/components/onboarding/CreateOwnOrganization.tsx` | 0 | 1 | 1 | Input (179) |
| `src/components/onboarding/MemberWelcomeCard.tsx` | 0 | 1 | 1 | Input (100) |
| `src/components/settings/AccountSection.tsx` | 0 | 1 | 1 | Input (164) |
| `src/components/settings/CurrencyCombobox.tsx` | 1 | 0 | 1 | Button role=combobox (97) |
| `src/components/sources/ScheduleDialog.tsx` | 1 | 0 | 1 | SELECT → select (10) |
| `src/components/sources/SourcesHistory.tsx` | 1 | 0 | 1 | SELECT → select (18) |
| `src/components/ui/command.tsx` | 0 | 1 | 1 | CommandPrimitive.Input (47) |
| `src/pages/AdminCompanies.tsx` | 0 | 1 | 1 | SelectTrigger (446) |
| `src/pages/Login.tsx` | 0 | 1 | 1 | Input (188) |
| `src/pages/Onboarding.tsx` | 0 | 1 | 1 | Input (257) |

## Ítems de nav y de lista (16)

| Archivo | `min-h-11` | `h-11` | Total | Elementos (líneas) |
|---|---:|---:|---:|---|
| `src/components/ingest/MetricPicker.tsx` | 3 | 0 | 3 | CommandItem (109, 144, 160) |
| `src/components/sources/OtherCards.tsx` | 3 | 0 | 3 | DropdownMenuItem (40, 41, 42) |
| `src/components/metrics/MetricsDataSourcesTab.tsx` | 2 | 0 | 2 | button (fila de lista) (178, 198) |
| `src/pages/Sources.tsx` | 2 | 0 | 2 | DropdownMenuItem (350, 354) |
| `src/components/dashboard/FirstUseGuide.tsx` | 1 | 0 | 1 | li (79) |
| `src/components/metrics/MetricPropertyPanel.tsx` | 1 | 0 | 1 | CollapsibleTrigger (fila de lista) (360) |
| `src/components/settings/CurrencyCombobox.tsx` | 1 | 0 | 1 | CommandItem (75) |
| `src/components/settings/TimezoneCombobox.tsx` | 1 | 0 | 1 | CommandItem (83) |
| `src/components/sources/GooglePickerDialog.tsx` | 1 | 0 | 1 | button (fila de lista) (168) |
| `src/components/TeamPermissionsPanel.tsx` | 1 | 0 | 1 | li (100) |

## Barras o controles exclusivamente móviles (2)

| Archivo | `min-h-11` | `h-11` | Total | Elementos (líneas) |
|---|---:|---:|---:|---|
| `src/components/AppLayout.tsx` | 1 | 0 | 1 | DropdownMenuItem (355) |
| `src/components/metrics/MetricsManager.tsx` | 1 | 0 | 1 | button (133) |

## Otros (19)

| Archivo | Línea | Clase | Elemento |
|---|---:|---|---|
| `src/components/ingest/ReviewStep.tsx` | 184 | `min-h-11` | label |
| `src/components/ingest/ReviewStep.tsx` | 683 | `min-h-11` | summary |
| `src/components/ingest/ReviewStep.tsx` | 775 | `min-h-11` | label |
| `src/components/ingest/ReviewStep.tsx` | 895 | `min-h-11` | summary |
| `src/components/ingest/ReviewStep.tsx` | 931 | `min-h-11` | label |
| `src/components/ingest/ReviewStep.tsx` | 944 | `min-h-11` | label |
| `src/components/ingest/WorkbookConnectFlow.tsx` | 517 | `min-h-11` | label |
| `src/components/metrics/InputsPanel.tsx` | 387 | `min-h-11` | div |
| `src/components/metrics/MetricsExplorerTab.tsx` | 379 | `h-11` | div |
| `src/components/onboarding/FundOwnerOnboarding.tsx` | 188 | `min-h-11` | summary |
| `src/components/reporting/ShareModeField.tsx` | 33 | `min-h-11` | div |
| `src/components/roadmap/AddRoadmapTaskDialog.tsx` | 159 | `min-h-11` | label |
| `src/components/roadmap/AddRoadmapTaskDialog.tsx` | 196 | `min-h-11` | label |
| `src/components/roadmap/AddRoadmapTaskDialog.tsx` | 200 | `min-h-11` | label |
| `src/components/settings/RegionalSettingsSection.tsx` | 157 | `min-h-11` | div |
| `src/components/ui/button.tsx` | 25 | `h-11` | definición de variantes (cva) buttonVariants |
| `src/components/ui/button.tsx` | 27 | `h-11` | definición de variantes (cva) buttonVariants |
| `src/components/ui/toggle.tsx` | 18 | `h-11` | definición de variantes (cva) toggleVariants |
| `src/pages/DataRoom.tsx` | 201 | `h-11` | div |
