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
  activateLoan,
  repayLoan,
  defaultLoan,
  recalculateLoan,
  getWorkflows,
  createWorkflow,
  transitionWorkflow,
  type OperatingWorkflow,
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
  const [annualRate, setAnnualRate] = useState('0');
  const [installments, setInstallments] = useState('12');
  const [firstDue, setFirstDue] = useState('');
  const [repaymentAmount, setRepaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [repaymentLoanId, setRepaymentLoanId] = useState('');
  const [cashAccountId, setCashAccountId] = useState('');
  const [principalAccountId, setPrincipalAccountId] = useState('');
  const [interestAccountId, setInterestAccountId] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [wageAmount, setWageAmount] = useState('');
  const [wageReference, setWageReference] = useState('');
  const [wageExpenseAccountId, setWageExpenseAccountId] = useState('');
  const [wageCashAccountId, setWageCashAccountId] = useState('');
  const [wages, setWages] = useState<OperatingWorkflow[]>([]);

  const load = async (id: string) => {
    if (!id) return;
    try {
      const [accountRows, journalRows, loanRows, wageRows] = await Promise.all([
        getLedgerAccounts(id), getJournals(id), getLoans(id), getWorkflows(id, 'worker_wage'),
      ]);
      setAccounts(accountRows);
      setJournals(journalRows);
      setLoans(loanRows);
      setWages(wageRows);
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

  const outstanding = loans.reduce((sum, loan) => sum + (loan.status === 'active' || loan.status === 'defaulted'
    ? loan.principal_minor - (loan.payments || []).reduce((paid, payment) => paid + payment.principal_minor, 0) : 0), 0);

  const recordRepayment = async (event: FormEvent) => {
    event.preventDefault();
    const amountMinor = Number(repaymentAmount);
    if (!repaymentLoanId || !Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !paymentReference.trim() ||
        !cashAccountId || !principalAccountId || !interestAccountId) return toast.error('Complete the repayment amount, reference and all three ledger accounts');
    try {
      await repayLoan(repaymentLoanId, {
        amount_minor: amountMinor, payment_reference: paymentReference.trim(),
        cash_account_id: cashAccountId, principal_account_id: principalAccountId, interest_account_id: interestAccountId,
      });
      setRepaymentAmount('');
      setPaymentReference('');
      await load(farmId);
      toast.success('Partial repayment posted and balanced journal recorded');
    } catch (error: any) { toast.error(error.message); }
  };

  return (
    <Page>
      <PageHeader icon={Landmark} title="Farm Finance" subtitle="Ledger accounting, loan amortization, partial settlements and wage payments" />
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
            <label className="block text-sm">Annual interest (basis points)<input type="number" min="0" className={inputClass} value={annualRate} onChange={(event) => setAnnualRate(event.target.value)} /></label>
            <button className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white" type="button" onClick={() => {
              if (!farmId || !lender || !Number.isSafeInteger(Number(principal)) || Number(principal) <= 0) return toast.error('Complete the loan fields');
              createLoan({ farm_id: farmId, lender, principal_minor: Number(principal), annual_rate_bps: Number(annualRate) }).then(() => load(farmId)).then(() => toast.success('Proposed loan created')).catch((error: any) => toast.error(error.message));
            }}>Create loan</button>
          </div>
          <div className="space-y-2">
            {loans.map((loan) => <div key={loan.id} className="space-y-3 rounded-xl border border-slate-200 p-3">
              <div><p className="font-medium">{loan.lender}</p><p className="text-sm text-slate-500">{loan.principal_minor.toLocaleString()} RWF · {loan.status} · {loan.schedules.length} installments · {(loan.payments || []).length} payments</p></div>
              {loan.status === 'proposed' && <div className="flex flex-wrap items-end gap-2">
                <label className="text-xs">Installments<input type="number" min="1" max="120" className={inputClass} value={installments} onChange={(event) => setInstallments(event.target.value)} /></label>
                <label className="text-xs">First due<input type="date" className={inputClass} value={firstDue} onChange={(event) => setFirstDue(event.target.value)} /></label>
                <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => {
                  if (!firstDue) return toast.error('Choose the first installment date');
                  activateLoan(loan.id, { installments: Number(installments), first_due_at: new Date(`${firstDue}T12:00:00Z`).toISOString() }).then(() => load(farmId)).then(() => toast.success('Loan activated')).catch((error: any) => toast.error(error.message));
                }}>Activate schedule</button>
              </div>}
              <div className="max-h-36 space-y-1 overflow-auto text-xs text-slate-600">
                {loan.schedules.map((schedule) => <p key={schedule.installment}>#{schedule.installment} · {new Date(schedule.due_at).toLocaleDateString()} · due {(schedule.principal_minor + schedule.interest_minor).toLocaleString()} · paid {schedule.paid_minor.toLocaleString()} · {schedule.status}</p>)}
              </div>
              {(loan.status === 'active' || loan.status === 'defaulted') && <div className="flex flex-wrap gap-2">
                <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => setRepaymentLoanId(loan.id)}>Record partial repayment</button>
                <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => recalculateLoan(loan.id).then(() => load(farmId)).then(() => toast.success('Future interest recalculated')).catch((error: any) => toast.error(error.message))}>Recalculate interest</button>
                {loan.status === 'active' && <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => defaultLoan(loan.id).then(() => load(farmId)).then(() => toast.success('Loan marked defaulted')).catch((error: any) => toast.error(error.message))}>Mark defaulted</button>}
              </div>}
              {(loan.payments || []).map((payment) => <p key={payment.id} className="text-xs text-slate-500">Payment {payment.payment_reference}: {payment.amount_minor.toLocaleString()} (principal {payment.principal_minor}, interest {payment.interest_minor})</p>)}
            </div>)}
          </div>
        </div>
      </Card>
      <Card title="Post partial loan repayment">
        <form className="grid gap-3 md:grid-cols-3" onSubmit={recordRepayment}>
          <label className="block text-sm">Amount (minor units)<input type="number" min="1" className={inputClass} value={repaymentAmount} onChange={(event) => setRepaymentAmount(event.target.value)} /></label>
          <label className="block text-sm">Payment reference<input className={inputClass} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /></label>
          <label className="block text-sm">Cash account<select className={inputClass} value={cashAccountId} onChange={(event) => setCashAccountId(event.target.value)}><option value="">Select cash asset</option>{accounts.filter((a) => a.type === 'asset').map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></label>
          <label className="block text-sm">Loan principal account<select className={inputClass} value={principalAccountId} onChange={(event) => setPrincipalAccountId(event.target.value)}><option value="">Select loan asset</option>{accounts.filter((a) => a.type === 'asset').map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></label>
          <label className="block text-sm">Interest income account<select className={inputClass} value={interestAccountId} onChange={(event) => setInterestAccountId(event.target.value)}><option value="">Select interest income</option>{accounts.filter((a) => a.type === 'income').map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></label>
          <button type="submit" className="self-end rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white">Post repayment</button>
          <p className="text-xs text-slate-500 md:col-span-3">Selected loan: {loans.find((loan) => loan.id === repaymentLoanId)?.lender || 'choose “Record partial repayment” on an active loan'}.</p>
        </form>
      </Card>
      <Card title="Worker wage approval and payment">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-sm">Worker ID<input className={inputClass} value={workerId} onChange={(event) => setWorkerId(event.target.value)} /></label>
          <label className="block text-sm">Wage amount (minor units)<input type="number" min="1" className={inputClass} value={wageAmount} onChange={(event) => setWageAmount(event.target.value)} /></label>
          <button type="button" className="self-end rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white" onClick={async () => {
            if (!farmId || !workerId || !Number.isSafeInteger(Number(wageAmount)) || Number(wageAmount) <= 0) return toast.error('Enter farm, worker and valid wage amount');
            try {
              await createWorkflow(farmId, 'worker_wage', { title: `Wage payment for ${workerId}`, payload: { worker_id: workerId, amount_minor: Number(wageAmount) } });
              setWages(await getWorkflows(farmId, 'worker_wage'));
              toast.success('Wage submitted for approval');
            } catch (error: any) { toast.error(error.message); }
          }}>Submit for approval</button>
          <label className="block text-sm">Expense account<select className={inputClass} value={wageExpenseAccountId} onChange={(event) => setWageExpenseAccountId(event.target.value)}><option value="">Select wage expense</option>{accounts.filter((a) => a.type === 'expense').map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></label>
          <label className="block text-sm">Cash/bank account<select className={inputClass} value={wageCashAccountId} onChange={(event) => setWageCashAccountId(event.target.value)}><option value="">Select cash asset</option>{accounts.filter((a) => a.type === 'asset').map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}</select></label>
          <label className="block text-sm">Payment reference<input className={inputClass} value={wageReference} onChange={(event) => setWageReference(event.target.value)} /></label>
        </div>
        <div className="mt-4 space-y-2">{wages.map((wage) => <div key={wage.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <span className="text-sm">{wage.title} · {wage.status} · {Number(wage.payload.amount_minor || 0).toLocaleString()} minor units {wage.payload.payment_reference ? `· ref ${wage.payload.payment_reference}` : ''}</span>
          {wage.status === 'pending_approval' && <button className="rounded border px-3 py-2 text-sm" onClick={() => transitionWorkflow(wage.id, 'approved').then(() => load(farmId)).then(() => toast.success('Wage approved')).catch((error: any) => toast.error(error.message))}>Approve</button>}
          {wage.status === 'approved' && <button className="rounded border px-3 py-2 text-sm" onClick={() => {
            if (!wageReference || !wageExpenseAccountId || !wageCashAccountId) return toast.error('Enter payment reference and choose accounts');
            transitionWorkflow(wage.id, 'paid', { payment_reference: wageReference, expense_account_id: wageExpenseAccountId, cash_account_id: wageCashAccountId })
              .then(() => load(farmId)).then(() => toast.success('Wage paid and journal posted')).catch((error: any) => toast.error(error.message));
          }}>Pay and post</button>}
        </div>)}</div>
      </Card>
    </Page>
  );
}
