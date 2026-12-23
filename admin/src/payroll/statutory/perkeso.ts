// PERKESO contributions. Sources, both on perkeso.gov.my under "Contribution Rate":
// Act 4 with Lindung 24 Jam (SKBBK), from June 2026 wages; Act 800 (EIS), from October 2024.
// Lindung 24 Jam rises to 1.00% on 1 June 2028 and 1.25% on 1 June 2031: PERKESO's new table goes in beside this one.
import type {Sen} from '../../lib/money';
import type {Status} from './epf';

/** `first`: injury and invalidity. `second`: injury only, for those sixty and over. */
export type SocsoCategory = 'first' | 'second';

/**
 * [wages up to, first category employer, employee invalidity, employee Lindung 24 Jam, second category employer, EIS each], in sen.
 * The employee's Lindung 24 Jam share is the same in both categories. The last row is every wage above RM6,000.
 */
type Row = readonly [upTo: Sen | null, firstEmployer: Sen, invalidity: Sen, lindung24: Sen, secondEmployer: Sen, eis: Sen];
export const PERKESO_ROWS: readonly Row[] = [
  [3000, 40, 10, 20, 30, 5],
  [5000, 70, 20, 30, 50, 10],
  [7000, 110, 30, 50, 80, 15],
  [100_00, 150, 40, 65, 110, 20],
  [140_00, 210, 60, 90, 150, 25],
  [200_00, 295, 85, 125, 210, 35],
  [300_00, 435, 125, 185, 310, 50],
  [400_00, 615, 175, 265, 440, 70],
  [500_00, 785, 225, 335, 560, 90],
  [600_00, 965, 275, 415, 690, 110],
  [700_00, 1135, 325, 485, 810, 130],
  [800_00, 1315, 375, 565, 940, 150],
  [900_00, 1485, 425, 635, 1060, 170],
  [1000_00, 1665, 475, 715, 1190, 190],
  [1100_00, 1835, 525, 785, 1310, 210],
  [1200_00, 2015, 575, 865, 1440, 230],
  [1300_00, 2185, 625, 935, 1560, 250],
  [1400_00, 2365, 675, 1015, 1690, 270],
  [1500_00, 2535, 725, 1085, 1810, 290],
  [1600_00, 2715, 775, 1165, 1940, 310],
  [1700_00, 2885, 825, 1235, 2060, 330],
  [1800_00, 3065, 875, 1315, 2190, 350],
  [1900_00, 3235, 925, 1385, 2310, 370],
  [2000_00, 3415, 975, 1465, 2440, 390],
  [2100_00, 3585, 1025, 1535, 2560, 410],
  [2200_00, 3765, 1075, 1615, 2690, 430],
  [2300_00, 3935, 1125, 1685, 2810, 450],
  [2400_00, 4115, 1175, 1765, 2940, 470],
  [2500_00, 4285, 1225, 1835, 3060, 490],
  [2600_00, 4465, 1275, 1915, 3190, 510],
  [2700_00, 4635, 1325, 1985, 3310, 530],
  [2800_00, 4815, 1375, 2065, 3440, 550],
  [2900_00, 4985, 1425, 2135, 3560, 570],
  [3000_00, 5165, 1475, 2215, 3690, 590],
  [3100_00, 5335, 1525, 2285, 3810, 610],
  [3200_00, 5515, 1575, 2365, 3940, 630],
  [3300_00, 5685, 1625, 2435, 4060, 650],
  [3400_00, 5865, 1675, 2515, 4190, 670],
  [3500_00, 6035, 1725, 2585, 4310, 690],
  [3600_00, 6215, 1775, 2665, 4440, 710],
  [3700_00, 6385, 1825, 2735, 4560, 730],
  [3800_00, 6565, 1875, 2815, 4690, 750],
  [3900_00, 6735, 1925, 2885, 4810, 770],
  [4000_00, 6915, 1975, 2965, 4940, 790],
  [4100_00, 7085, 2025, 3035, 5060, 810],
  [4200_00, 7265, 2075, 3115, 5190, 830],
  [4300_00, 7435, 2125, 3185, 5310, 850],
  [4400_00, 7615, 2175, 3265, 5440, 870],
  [4500_00, 7785, 2225, 3335, 5560, 890],
  [4600_00, 7965, 2275, 3415, 5690, 910],
  [4700_00, 8135, 2325, 3485, 5810, 930],
  [4800_00, 8315, 2375, 3565, 5940, 950],
  [4900_00, 8485, 2425, 3635, 6060, 970],
  [5000_00, 8665, 2475, 3715, 6190, 990],
  [5100_00, 8835, 2525, 3785, 6310, 1010],
  [5200_00, 9015, 2575, 3865, 6440, 1030],
  [5300_00, 9185, 2625, 3935, 6560, 1050],
  [5400_00, 9365, 2675, 4015, 6690, 1070],
  [5500_00, 9535, 2725, 4085, 6810, 1090],
  [5600_00, 9715, 2775, 4165, 6940, 1110],
  [5700_00, 9885, 2825, 4235, 7060, 1130],
  [5800_00, 100_65, 2875, 4315, 7190, 1150],
  [5900_00, 102_35, 2925, 4385, 7310, 1170],
  [6000_00, 104_15, 2975, 4465, 7440, 1190],
  [null, 104_15, 2975, 4465, 7440, 1190],
];

export type Perkeso = {employer: Sen; invalidity: Sen; lindung24: Sen; eisEmployer: Sen; eisEmployee: Sen};
export const NO_PERKESO: Perkeso = {employer: 0, invalidity: 0, lindung24: 0, eisEmployer: 0, eisEmployee: 0};

export function perkeso(wages: Sen, {category, hasEis}: {category: SocsoCategory | null; hasEis: boolean}): Perkeso {
  if (wages <= 0) return NO_PERKESO;
  const row = PERKESO_ROWS.find(([upTo]) => upTo === null || wages <= upTo);
  if (!row) return NO_PERKESO;
  const [, firstEmployer, invalidity, lindung24, secondEmployer, eis] = row;
  const act4 =
    category === 'first' ? {employer: firstEmployer, invalidity, lindung24}
    : category === 'second' ? {employer: secondEmployer, invalidity: 0, lindung24}
    : {employer: 0, invalidity: 0, lindung24: 0};
  return {...act4, eisEmployer: hasEis ? eis : 0, eisEmployee: hasEis ? eis : 0};
}

export const socsoCategoryAt = (age: number): SocsoCategory => (age >= 60 ? 'second' : 'first');
/**
 * EIS runs from eighteen until sixty (Act 800, First Schedule). Foreign staff are left out, as payrolls
 * do in practice; the exemption itself (section 83) is an order this app has no copy of.
 */
export const hasEisAt = (age: number, status: Status): boolean => status !== 'foreign' && age >= 18 && age < 60;
