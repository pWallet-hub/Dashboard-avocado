import { useEffect, useState, type FormEvent } from 'react';
import { Landmark } from 'lucide-react';
import { Page, PageHeader, Card, StatGrid, StatCard } from '../../components/Ui/kit';
import { useToast } from '../../components/Ui/useToast';
import {
  getLedgerAccounts,
  createLedgerAccount,
  getJournals,
  createJournal,
  postJournal,
  reverseJournal,
  getLoans,
  createLoan,
  type LedgerAccount,
  type FarmJournal,
  type FarmLoan,
} from '../../services/operatingService';

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';

export default function Finance() {
  const toast = useToast();
  const [farmId, setFarmId] = useState('');
  const [accounts, setAccounts] = useState<LedgerAccount[]>([]);
  const [journals, setJournals] = useState<FarmJournal[]>([]);
  const [loans, setLoans] = useState<FarmLoan[]>([]);
  const [accountCode, setAccountCode] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState<'asset' | 'liability' | 'income' | 'expense' | 'equity'>('expense');
  const [journalReference, setJournalReference] = useState('');
  const [journalDescription, setJournalDescription] = useState('');
  const [debitAccount, setDebitAccount] = useState('');
  const [creditAccount, setCreditAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [lender, setLender] = useState('');
  const [principal, setPrincipal] = useState('');

  const load = async (id: string) => {
    if (!id) return;
    try {
      const [accountRows, journalRows, loanRows] = await Promise.all([getLedgerAccounts(id), getJournals(id), getLoans(id)]);
      setAccounts(accountRows);
      setJournals(journalRows);
      setLoans(loanRows);
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  useEffect(() => {
    void load(farmId);
  }, [farmId]);

  const addAccount = async (event: FormEvent) => {
    event.preventDefault();
    if (!farmId) return toast.error('Farm ID is required');
    try {
      await createLedgerAccount(farmId, { code: accountCode, name: accountName, type: accountType });
      setAccountCode('');
      setAccountName('');
      await load(farmId);
      toast.success('Ledger account created');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const addJournal = async (event: FormEvent) => {
    event.preventDefault();
    const minor = Number(amount);
    if (!farmId || !journalReference || !debitAccount || !creditAccount || !Number.isSafeInteger(minor) || minor <= 0) {
      return toast.error('Complete a balanced journal with a positive RWF amount');
    }
    try {
      await createJournal({
        farm_id: farmId,
        reference: journalReference,
        description: journalDescription || journalReference,
        currency: 'RWF',
        lines: [
          { account_id: debitAccount, debit_minor: minor, credit_minor: 0 },
          { account_id: creditAccount, debit_minor: 0, credit_minor: minor },
        ],
      });
      setJournalReference('');
      setJournalDescription('');
      setAmount('');
      await load(farmId);
      toast.success('Journal created');
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const outstanding = loans.reduce((sum, loan) => sum + (loan.status === 'active' ? loan.principal_minor : 0), 0);

  return (
    <Page>
      <PageHeader icon={Landmark} title="Farm Finance" subtitle="Ledger accounts, journal entries, reversals and loan schedules" />
      <Card title="Farm scope">
        <label className="block text-sm font-medium text-slate-700">Farm ID
          <input className={inputClass} value={farmId} onChange={(event) => setFarmId(event.target.value)} placeholder="UUID" />
        </label>
      </Card>
      <StatGrid>
        <StatCard label="Ledger accounts" value={accounts.length} />
        <StatCard label="Journals" value={journals.length} />
        <StatCard label="Posted journals" value={journals.filter((item) => item.status === 'posted').length} />
        <StatCard label="Active loan principal" value={`${outstanding.toLocaleString()} RWF`} />
      </StatGrid>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Create ledger account">
          <form className="space-y-4" onSubmit={addAccount}>
            <label className="block text-sm">Code<input className={inputClass} value={accountCode} onChange={(event) => setAccountCode(event.target.value)} /></label>
            <label className="block text-sm">Name<input className={inputClass} value={accountName} onChange={(event) => setAccountName(event.target.value)} /></label>
            <label className="block text-sm">Type
              <select className={inputClass} value={accountType} onChange={(event) => setAccountType(event.target.value as typeof accountType)}>
                <option value="asset">Asset</option><option value="liability">Liability</option><option value="income">Income</option><option value="expense">Expense</option><option value="equity">Equity</option>
              </select>
            </label>
            <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white" type="submit">Create account</button>
          </form>
        </Card>
        <Card title="Create balanced journal">
          <form className="space-y-4" onSubmit={addJournal}>
            <label className="block text-sm">Reference<input className={inputClass} value={journalReference} onChange={(event) => setJournalReference(event.target.value)} /></label>
            <label className="block text-sm">Description<input className={inputClass} value={journalDescription} onChange={(event) => setJournalDescription(event.target.value)} /></label>
            <label className="block text-sm">Debit account
              <select className={inputClass} value={debitAccount} onChange={(event) => setDebitAccount(event.target.value)}><option value="">Select account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select>
            </label>
            <label className="block text-sm">Credit account
              <select className={inputClass} value={creditAccount} onChange={(event) => setCreditAccount(event.target.value)}><option value="">Select account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select>
            </label>
            <label className="block text-sm">Amount (RWF minor units)<input type="number" className={inputClass} value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
            <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white" type="submit">Create journal</button>
          </form>
        </Card>
      </div>
      <Card title="Journals">
        {journals.length === 0 ? <p className="text-sm text-slate-500">No journals</p> : (
          <div className="space-y-3">
            {journals.map((journal) => (
              <div key={journal.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 md:flex-row md:items-center md:justify-between">
                <div><p className="font-medium">{journal.reference}</p><p className="text-sm text-slate-500">{journal.description}</p><p className="text-xs text-slate-500">{journal.status} · {journal.lines.length} lines</p></div>
                <div className="flex gap-2">
                  {journal.status === 'draft' && <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => postJournal(journal.id).then(() => load(farmId)).then(() => toast.success('Journal posted')).catch((error: any) => toast.error(error.message))}>Post</button>}
                  {journal.status === 'posted' && <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => reverseJournal(journal.id).then(() => load(farmId)).then(() => toast.success('Journal reversed')).catch((error: any) => toast.error(error.message))}>Reverse</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Loans">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <label className="block text-sm">Lender<input className={inputClass} value={lender} onChange={(event) => setLender(event.target.value)} /></label>
            <label className="block text-sm">Principal (RWF minor units)<input type="number" className={inputClass} value={principal} onChange={(event) => setPrincipal(event.target.value)} /></label>
            <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white" type="button" onClick={() => {
              if (!farmId || !lender || !Number.isSafeInteger(Number(principal)) || Number(principal) <= 0) return toast.error('Complete the loan fields');
              createLoan({ farm_id: farmId, lender, principal_minor: Number(principal) }).then(() => load(farmId)).then(() => toast.success('Loan created')).catch((error: any) => toast.error(error.message));
            }}>Create loan</button>
          </div>
          <div className="space-y-2">
            {loans.map((loan) => <div key={loan.id} className="rounded-xl border border-slate-200 p-3"><p className="font-medium">{loan.lender}</p><p className="text-sm text-slate-500">{loan.principal_minor.toLocaleString()} RWF · {loan.status} · {loan.schedules.length} installments</p></div>)}
          </div>
        </div>
      </Card>
    </Page>
  );
}
