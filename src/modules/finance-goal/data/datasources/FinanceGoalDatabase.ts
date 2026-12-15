import Dexie, { Table } from 'dexie'
import type { FinancialGoalModel, InvestorModel, PortfolioModel, SIPModel, ScenarioSettingsModel } from '../models'
import { createStorageDatabase } from '../../../../core/persistence/storage'

export class FinanceGoalDatabase extends Dexie {
  portfolios!: Table<PortfolioModel>
  sip!: Table<SIPModel>
  goals!: Table<FinancialGoalModel>
  investors!: Table<InvestorModel>
  settings!: Table<ScenarioSettingsModel>

  constructor() {
    super('finance-db')

    this.version(2).stores({
      portfolios: `
        id,
        investorId
      `,
      sip: `
        id,
        portfolioId,
        investorId,
        status
      `,
      goals: `
        id,
        investorId
      `,
      investors: `
        id
      `,
      settings: `
        key
      `,
    })
  }
}

export const localFinanceDb = new FinanceGoalDatabase()
export const financeDb = createStorageDatabase<{
  portfolios: PortfolioModel; sip: SIPModel; goals: FinancialGoalModel; investors: InvestorModel; settings: ScenarioSettingsModel
}>(localFinanceDb, {
  portfolios: { name: 'FinancePortfolios', fields: {
    id: 'text', amcName: 'text', scheme: 'text', type: 'text', folio: 'text', investorId: 'text',
    unitBalance: 'real', navDate: 'text', currentValue: 'real', costValue: 'real', appreciation: 'real',
    weightedAvg: 'real', xirr: 'real', sync: 'boolean', userId: 'text',
  } },
  sip: { name: 'FinanceSips', fields: {
    id: 'text', name: 'text', portfolioId: 'text', investorId: 'text', amount: 'real', frequency: 'text',
    startDate: 'text', endDate: 'text', status: 'text', icon: 'text', sync: 'boolean', userId: 'text',
  } },
  goals: { name: 'FinanceGoals', fields: {
    id: 'text', name: 'text', description: 'text', startDate: 'text', targetDate: 'text', targetAmount: 'real',
    currentAmount: 'real', investorIds: 'json', portfolioIds: 'json', sipIds: 'json', expectedGrowthRate: 'real',
    icon: 'text', sync: 'boolean', userId: 'text',
  } },
  investors: { name: 'FinanceInvestors', fields: { id: 'text', name: 'text', mobile: 'text', pan: 'text', sync: 'boolean', userId: 'text' } },
  settings: { name: 'FinanceScenarioSettings', key: 'key', fields: { key: 'text', scenarios: 'json', updatedAt: 'text' } },
})
