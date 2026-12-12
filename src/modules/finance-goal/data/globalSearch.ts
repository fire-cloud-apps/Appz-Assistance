import type { GlobalSearchModule } from '../../../core/services/globalSearch'
import { FinanceGoalDatasource } from './datasources/FinanceGoalDatasource'
import { GoalRepository, InvestorRepository, PortfolioRepository, SIPRepository } from './repositories'

const datasource = new FinanceGoalDatasource()
const goals = new GoalRepository(datasource)
const investors = new InvestorRepository(datasource)
const portfolios = new PortfolioRepository(datasource)
const sips = new SIPRepository(datasource)

export const loadSearchGoal = (id: string) => goals.getById(id)
export const loadSearchInvestor = (id: string) => investors.getById(id)
export const loadSearchPortfolio = (id: string) => portfolios.getById(id)
export const loadSearchSIP = (id: string) => sips.getById(id)

export const financeSearchModule: GlobalSearchModule = {
  id: 'financial-goals',
  label: 'Finance Goals',
  icon: 'lucide:target',
  getItems: async () => {
    const [goalItems, investorItems, portfolioItems, sipItems] = await Promise.all([
      goals.getAll(), investors.getAll(), portfolios.getAll(), sips.getAll(),
    ])
    return [
      ...goalItems.map(goal => ({
        id: `goal:${goal.id}`,
        title: goal.name,
        description: goal.description,
        type: 'Goal',
        path: `/finance/goals?itemId=${encodeURIComponent(goal.id)}`,
      })),
      ...investorItems.map(investor => ({
        id: `investor:${investor.id}`,
        title: investor.name,
        description: '',
        type: 'Investor',
        path: `/finance/investors?itemId=${encodeURIComponent(investor.id)}`,
      })),
      ...portfolioItems.map(portfolio => ({
        id: `portfolio:${portfolio.id}`,
        title: portfolio.scheme,
        description: `${portfolio.amcName} ${portfolio.type}`,
        type: 'Portfolio',
        path: `/finance/portfolio?itemId=${encodeURIComponent(portfolio.id)}`,
      })),
      ...sipItems.map(sip => ({
        id: `sip:${sip.id}`,
        title: sip.name,
        description: '',
        type: 'SIP',
        path: `/finance/sip?itemId=${encodeURIComponent(sip.id)}`,
      })),
    ]
  },
}
