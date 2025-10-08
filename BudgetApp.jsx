import React, { useState, useEffect, useMemo } from 'react';
import { Download, LayoutDashboard, Send, TrendingUp, DollarSign, ListChecks } from 'lucide-react';

// === Configuration and Constants ===
// !!! IMPORTANT: REPLACE THIS WITH YOUR DEPLOYED GAS WEB APP URL !!!
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbzyIYmyjluXxcD-HUxu-hPqq9Pawc0xiZjT_abMwu8P8cUSVhfB-pFQTV9AY0ba-Z6MKA/exec'; 

const SHEET_NAMES = {
    ALLOCATION_NOTICE: 'แจ้งจัดสรร',
    BUDGET_ALLOCATION: 'จัดสรรงบประมาณ',
    BUDGET_PLAN: 'แผนงบประมาณ',
    BUDGET_CONTROL: 'คุมงบประมาณ'
};

const NAV_ITEMS = [
    { id: 'notice', label: 'แจ้งจัดสรร', icon: Send },
    { id: 'allocation', label: 'จัดสรรงบประมาณ', icon: DollarSign },
    { id: 'plan', label: 'แผนงบประมาณ', icon: ListChecks },
    { id: 'control', label: 'คุมงบประมาณ', icon: TrendingUp },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
];

const WORKGROUP_OPTIONS = ['กลุ่ม พส.', 'กลุ่ม ปป.', 'กลุ่ม มธ.', 'กลุ่ม บส.', 'กลุ่ม บท.', 'กลุ่ม สป.'];
const EXPENSE_CATEGORIES = ['ค่าจ้างเหมาบุคลากร', 'ลงทะเบียนอบรม', 'เดินทางไปราชการ', 'ประชุมราชการ', 'ค่าโทรศัพท์', 'ค่ากระดาษ', 'หมึกPrinter', 'ค่าเช่าห้องประชุม', 'OT', 'อื่นๆ'];


/**
 * Helper function for API calls with exponential backoff.
 */
const fetchDataWithBackoff = async (url, options = {}, retries = 3) => {
    for (let i = 0; i < retries; i++) {
        try {
            const response = await fetch(url, options);
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            const data = await response.json();
            if (data.error) throw new Error(data.error);
            return data;
        } catch (error) {
            console.error(`Attempt ${i + 1} failed:`, error);
            if (i < retries - 1) {
                const delay = Math.pow(2, i) * 1000 + Math.random() * 1000;
                await new Promise(resolve => setTimeout(resolve, delay));
            } else {
                throw new Error('All retries failed to fetch data.');
            }
        }
    }
};

/**
 * Main application component.
 */
const App = () => {
    const [activeMenu, setActiveMenu] = useState('dashboard');
    const [data, setData] = useState({
        [SHEET_NAMES.ALLOCATION_NOTICE]: [],
        [SHEET_NAMES.BUDGET_ALLOCATION]: [],
        [SHEET_NAMES.BUDGET_CONTROL]: [],
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [message, setMessage] = useState('');

    // Fetch all data on initial load and when needed
    const fetchAllData = async () => {
        if (GAS_API_URL === 'YOUR_DEPLOYED_GAS_WEB_APP_URL_HERE') {
             setError("กรุณาเปลี่ยน GAS_API_URL ในโค้ดให้เป็น URL ของ Apps Script ที่คุณ Deploy แล้ว");
             return;
        }

        setLoading(true);
        setError(null);
        try {
            const allData = await fetchDataWithBackoff(`${GAS_API_URL}?action=getAllData`);
            // The keys of allData object are the sheet names
            setData(prev => ({
                ...prev,
                ...allData
            }));
        } catch (err) {
            setError('เกิดข้อผิดพลาดในการดึงข้อมูล: ' + err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAllData();
    }, []);

    // Function to handle data submission (Add or Update)
    const handleSubmit = async (sheetName, formData, action = 'add') => {
        setLoading(true);
        setError(null);
        setMessage('');

        try {
            const response = await fetchDataWithBackoff(`${GAS_API_URL}?sheet=${sheetName}&action=${action}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });

            if (response.success) {
                setMessage(`บันทึก/อัปเดตข้อมูลสำเร็จในเมนู ${sheetName}!`);
                // Re-fetch all data to ensure local state is synchronized
                await fetchAllData();
            } else {
                throw new Error(response.error || 'การบันทึกข้อมูลไม่สำเร็จ');
            }
        } catch (err) {
            setError('เกิดข้อผิดพลาดในการบันทึกข้อมูล: ' + err.message);
        } finally {
            setLoading(false);
            setTimeout(() => setMessage(''), 5000); // Clear message after 5 seconds
        }
    };

    // Derived data and calculations for Budget Plan and Dashboard
    const processedData = useMemo(() => {
        const allocationData = data[SHEET_NAMES.BUDGET_ALLOCATION];
        const controlData = data[SHEET_NAMES.BUDGET_CONTROL];

        // 1. Calculate actual spending per project
        const spendingMap = controlData.reduce((acc, item) => {
            const key = item['โครงการ'];
            const spent = parseFloat(item['งบประมาณใช้จริง']) || 0;
            const commitment = parseFloat(item['ผูกพัน/ตัดงบ']) || 0;
            
            if (key) {
                acc[key] = {
                    totalSpent: (acc[key]?.totalSpent || 0) + spent,
                    totalCommitment: (acc[key]?.totalCommitment || 0) + commitment,
                    details: [...(acc[key]?.details || []), item]
                };
            }
            return acc;
        }, {});

        // 2. Combine allocation and spending for Budget Plan view
        const budgetPlan = allocationData.map(alloc => {
            const projectTitle = alloc['โครงการ'];
            const allocated = parseFloat(alloc['งบประมาณ']) || 0;
            const spending = spendingMap[projectTitle]?.totalSpent || 0;

            return {
                ...alloc,
                'งบประมาณที่ได้รับ': allocated,
                'งบประมาณใช้จริง': spending,
                'งบประมาณคงเหลือ': allocated - spending,
                'กลุ่มงาน': alloc['กลุ่มงาน'] || 'ไม่มีกลุ่มงาน',
            };
        });

        // 3. Grouped summaries for Dashboard
        const summaries = budgetPlan.reduce((acc, item) => {
            const group = item['กลุ่มงาน'] || 'N/A';
            const plan = item['แผนงาน'] || 'N/A';
            const budget = item['งบประมาณที่ได้รับ'] || 0;
            const spent = item['งบประมาณใช้จริง'] || 0;

            // Group Summary
            acc.group[group] = {
                allocated: (acc.group[group]?.allocated || 0) + budget,
                spent: (acc.group[group]?.spent || 0) + spent
            };
            
            // Plan Summary
            acc.plan[plan] = {
                allocated: (acc.plan[plan]?.allocated || 0) + budget,
                spent: (acc.plan[plan]?.spent || 0) + spent
            };

            return acc;
        }, { group: {}, plan: {} });
        
        // 4. Budget Control Detailed View (Grouped by Workgroup)
        const controlView = allocationData.map(alloc => {
            const projectTitle = alloc['โครงการ'];
            const allocated = parseFloat(alloc['งบประมาณ']) || 0;
            const group = alloc['กลุ่มงาน'] || 'ไม่มีกลุ่มงาน';
            const projectSpending = spendingMap[projectTitle]?.totalSpent || 0;
            const remaining = allocated - projectSpending;

            return {
                ...alloc,
                group: group,
                allocated: allocated,
                spent: projectSpending,
                remaining: remaining,
                // Attach control details for display
                details: spendingMap[projectTitle]?.details || [],
            };
        });


        return {
            budgetPlan,
            spendingMap,
            summaries,
            controlView
        };
    }, [data]);

    // === UI Helper Components ===

    const NavItem = ({ id, label, Icon }) => (
        <button
            onClick={() => setActiveMenu(id)}
            className={`flex items-center space-x-2 px-4 py-3 text-sm font-medium transition duration-300 rounded-lg hover:bg-sky-700 hover:text-white ${
                activeMenu === id ? 'bg-sky-600 text-white shadow-lg' : 'text-sky-100'
            }`}
        >
            <Icon size={18} />
            <span>{label}</span>
        </button>
    );

    const Card = ({ title, children, className = '' }) => (
        <div className={`bg-white p-6 rounded-xl shadow-xl ${className}`}>
            <h2 className="text-xl font-bold mb-4 text-sky-800 border-b pb-2">{title}</h2>
            {children}
        </div>
    );
    
    const CustomDropdown = ({ label, name, value, options, onChange, required = false, disabled = false }) => (
        <div className="flex flex-col mb-4">
            <label className="text-sm font-medium text-gray-700 mb-1">
                {label} {required && <span className="text-red-500">*</span>}
            </label>
            <select
                name={name}
                value={value}
                onChange={onChange}
                required={required}
                disabled={disabled}
                className={`p-2 border rounded-lg focus:ring-sky-500 focus:border-sky-500 transition duration-150 ${disabled ? 'bg-gray-100 text-gray-500' : 'bg-white'}`}
            >
                <option value="" disabled>{`เลือก${label}`}</option>
                {options.map((option, index) => (
                    <option key={index} value={option}>{option}</option>
                ))}
            </select>
        </div>
    );

    const InfoBox = ({ title, value, unit = 'บาท', color = 'bg-sky-500' }) => (
        <div className={`p-4 rounded-xl text-white shadow-lg ${color}`}>
            <p className="text-sm font-light opacity-80">{title}</p>
            <p className="text-3xl font-extrabold mt-1">
                {new Intl.NumberFormat('th-TH').format(value)}
            </p>
            <p className="text-sm opacity-80 mt-1">{unit}</p>
        </div>
    );
    
    // === Menu Components ===

    const AllocationNotice = () => {
        const [form, setForm] = useState({
            'แผนงาน': '',
            'ผลผลิต/โครงการ': '',
            'กิจกรรมหลัก': '',
            'รหัสโครงการ': '',
            'รหัสงบประมาณ': '',
        });
        const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });
        const handleSave = (e) => {
            e.preventDefault();
            handleSubmit(SHEET_NAMES.ALLOCATION_NOTICE, form);
            setForm({ 'แผนงาน': '', 'ผลผลิต/โครงการ': '', 'กิจกรรมหลัก': '', 'รหัสโครงการ': '', 'รหัสงบประมาณ': '' });
        };

        const headers = ['แผนงาน', 'ผลผลิต/โครงการ', 'กิจกรรมหลัก', 'รหัสโครงการ', 'รหัสงบประมาณ'];

        return (
            <Card title="แจ้งจัดสรรงบประมาณ (กำหนดแผนงาน)">
                <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {headers.map(header => (
                        <div key={header} className="flex flex-col">
                            <label className="text-sm font-medium text-gray-700 mb-1">{header} <span className="text-red-500">*</span></label>
                            <input
                                type="text"
                                name={header}
                                value={form[header]}
                                onChange={handleChange}
                                required
                                className="p-2 border rounded-lg focus:ring-sky-500 focus:border-sky-500 transition duration-150"
                            />
                        </div>
                    ))}
                    <div className="md:col-span-2 mt-2">
                        <button type="submit" disabled={loading} className="w-full bg-green-500 text-white py-2 rounded-lg font-bold hover:bg-green-600 transition duration-200 disabled:opacity-50">
                            {loading ? 'กำลังบันทึก...' : 'บันทึกแจ้งจัดสรร'}
                        </button>
                    </div>
                </form>

                <div className="mt-8 border-t pt-4">
                    <h3 className="text-lg font-semibold text-sky-800 mb-3">รายการแจ้งจัดสรรที่บันทึกไว้</h3>
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-sky-50">
                                <tr>
                                    {headers.map(h => (
                                        <th key={h} className="px-3 py-3 text-left text-xs font-bold text-sky-700 uppercase tracking-wider">{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                                {data[SHEET_NAMES.ALLOCATION_NOTICE].slice(0, 10).map((item, index) => (
                                    <tr key={index} className="hover:bg-sky-50">
                                        {headers.map(h => (
                                            <td key={h} className="px-3 py-3 whitespace-nowrap text-sm text-gray-500">{item[h]}</td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {data[SHEET_NAMES.ALLOCATION_NOTICE].length === 0 && <p className="text-center text-gray-500 mt-4">ยังไม่มีข้อมูลแจ้งจัดสรร</p>}
                </div>
            </Card>
        );
    };

    const BudgetAllocation = () => {
        const allocationNotices = data[SHEET_NAMES.ALLOCATION_NOTICE];

        const [form, setForm] = useState({
            'แผนงาน': '',
            'ผลผลิต/โครงการ': '',
            'กิจกรรมหลัก': '',
            'โครงการ': '',
            'งบประมาณ': '',
            'รหัสโครงการ': '',
            'รหัสงบประมาณ': '',
            'กลุ่มงาน': '',
            'id': ''
        });

        const availableAllocations = useMemo(() => {
            // Create a unique list of combined key: value for dropdowns
            return allocationNotices.map(item => ({
                plan: item['แผนงาน'],
                outputProject: item['ผลผลิต/โครงการ'],
                majorActivity: item['กิจกรรมหลัก'],
                projectCode: item['รหัสโครงการ'],
                budgetCode: item['รหัสงบประมาณ']
            })).filter((v, i, a) => a.findIndex(t => (
                t.plan === v.plan &&
                t.outputProject === v.outputProject &&
                t.majorActivity === v.majorActivity &&
                t.projectCode === v.projectCode &&
                t.budgetCode === v.budgetCode
            )) === i);
        }, [allocationNotices]);

        const handleChange = (e) => {
            const { name, value } = e.target;
            let newForm = { ...form, [name]: value };

            // Logic to link dropdowns based on selected "แผนงาน"
            if (['แผนงาน', 'ผลผลิต/โครงการ', 'กิจกรรมหลัก', 'รหัสโครงการ', 'รหัสงบประมาณ'].includes(name)) {
                const matchedItem = allocationNotices.find(item =>
                    item['แผนงาน'] === newForm['แผนงาน'] &&
                    item['ผลผลิต/โครงการ'] === newForm['ผลผลิต/โครงการ'] &&
                    item['กิจกรรมหลัก'] === newForm['กิจกรรมหลัก'] &&
                    item['รหัสโครงการ'] === newForm['รหัสโครงการ'] &&
                    item['รหัสงบประมาณ'] === newForm['รหัสงบประมาณ']
                );
                
                // If matched, fill in all related fields
                if (matchedItem) {
                    newForm['แผนงาน'] = matchedItem['แผนงาน'];
                    newForm['ผลผลิต/โครงการ'] = matchedItem['ผลผลิต/โครงการ'];
                    newForm['กิจกรรมหลัก'] = matchedItem['กิจกรรมหลัก'];
                    newForm['รหัสโครงการ'] = matchedItem['รหัสโครงการ'];
                    newForm['รหัสงบประมาณ'] = matchedItem['รหัสงบประมาณ'];
                }
            }

            setForm(newForm);
        };

        const handleSave = (e) => {
            e.preventDefault();
            // Ensure Budget is a number
            const budget = parseFloat(form['งบประมาณ']) || 0;
            if(budget <= 0) {
                 setError('กรุณากรอกงบประมาณที่จัดสรรให้ถูกต้อง');
                 return;
            }

            handleSubmit(SHEET_NAMES.BUDGET_ALLOCATION, { ...form, 'งบประมาณ': budget, 'id': form.id || crypto.randomUUID() }, form.id ? 'update' : 'add');
            // Reset form
            setForm({ 'แผนงาน': '', 'ผลผลิต/โครงการ': '', 'กิจกรรมหลัก': '', 'โครงการ': '', 'งบประมาณ': '', 'รหัสโครงการ': '', 'รหัสงบประมาณ': '', 'กลุ่มงาน': '', 'id': '' });
        };
        
        const handleEdit = (item) => {
            setForm(item);
            setMessage('กำลังแก้ไขรายการจัดสรรงบประมาณ');
        };

        const headers = ['แผนงาน', 'ผลผลิต/โครงการ', 'กิจกรรมหลัก', 'โครงการ', 'งบประมาณ', 'รหัสโครงการ', 'รหัสงบประมาณ', 'กลุ่มงาน'];

        return (
            <Card title={`จัดสรรงบประมาณ ${form.id ? '(กำลังแก้ไข)' : '(เพิ่มรายการใหม่)'}`}>
                <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <CustomDropdown
                        label="แผนงาน"
                        name="แผนงาน"
                        value={form['แผนงาน']}
                        options={[...new Set(availableAllocations.map(a => a.plan))]}
                        onChange={handleChange}
                        required
                    />
                    <CustomDropdown
                        label="ผลผลิต/โครงการ (จากแผน)"
                        name="ผลผลิต/โครงการ"
                        value={form['ผลผลิต/โครงการ']}
                        options={[...new Set(availableAllocations.filter(a => a.plan === form['แผนงาน']).map(a => a.outputProject))]}
                        onChange={handleChange}
                        required
                        disabled={!form['แผนงาน']}
                    />
                    <CustomDropdown
                        label="กิจกรรมหลัก (จากแผน)"
                        name="กิจกรรมหลัก"
                        value={form['กิจกรรมหลัก']}
                        options={[...new Set(availableAllocations.filter(a => a.plan === form['แผนงาน'] && a.outputProject === form['ผลผลิต/โครงการ']).map(a => a.majorActivity))]}
                        onChange={handleChange}
                        required
                        disabled={!form['ผลผลิต/โครงการ']}
                    />
                    <CustomDropdown
                        label="รหัสโครงการ (จากแผน)"
                        name="รหัสโครงการ"
                        value={form['รหัสโครงการ']}
                        options={[...new Set(availableAllocations.filter(a => a.plan === form['แผนงาน'] && a.majorActivity === form['กิจกรรมหลัก']).map(a => a.projectCode))]}
                        onChange={handleChange}
                        required
                        disabled={!form['กิจกรรมหลัก']}
                    />
                    <CustomDropdown
                        label="รหัสงบประมาณ (จากแผน)"
                        name="รหัสงบประมาณ"
                        value={form['รหัสงบประมาณ']}
                        options={[...new Set(availableAllocations.filter(a => a.plan === form['แผนงาน'] && a.projectCode === form['รหัสโครงการ']).map(a => a.budgetCode))]}
                        onChange={handleChange}
                        required
                        disabled={!form['รหัสโครงการ']}
                    />
                    <CustomDropdown
                        label="กลุ่มงาน"
                        name="กลุ่มงาน"
                        value={form['กลุ่มงาน']}
                        options={WORKGROUP_OPTIONS}
                        onChange={handleChange}
                        required
                    />

                    <div className="flex flex-col">
                        <label className="text-sm font-medium text-gray-700 mb-1">โครงการ <span className="text-red-500">*</span></label>
                        <input type="text" name="โครงการ" value={form['โครงการ']} onChange={handleChange} required className="p-2 border rounded-lg focus:ring-sky-500 focus:border-sky-500"/>
                    </div>
                    <div className="flex flex-col">
                        <label className="text-sm font-medium text-gray-700 mb-1">งบประมาณ (บาท) <span className="text-red-500">*</span></label>
                        <input type="number" step="1" min="0" name="งบประมาณ" value={form['งบประมาณ']} onChange={handleChange} required className="p-2 border rounded-lg focus:ring-sky-500 focus:border-sky-500"/>
                    </div>
                    
                    <div className="lg:col-span-3 mt-2 flex space-x-2">
                        <button type="submit" disabled={loading} className="flex-1 bg-sky-600 text-white py-2 rounded-lg font-bold hover:bg-sky-700 transition duration-200 disabled:opacity-50">
                            {loading ? 'กำลังบันทึก...' : form.id ? 'อัปเดตรายการ' : 'บันทึกจัดสรรงบประมาณ'}
                        </button>
                        {form.id && (
                            <button type="button" onClick={() => setForm({ 'แผนงาน': '', 'ผลผลิต/โครงการ': '', 'กิจกรรมหลัก': '', 'โครงการ': '', 'งบประมาณ': '', 'รหัสโครงการ': '', 'รหัสงบประมาณ': '', 'กลุ่มงาน': '', 'id': '' })} className="px-4 bg-gray-400 text-white py-2 rounded-lg font-bold hover:bg-gray-500 transition duration-200">
                                ยกเลิกแก้ไข
                            </button>
                        )}
                    </div>
                </form>
                
                <div className="mt-8 border-t pt-4">
                    <h3 className="text-lg font-semibold text-sky-800 mb-3">รายการจัดสรรงบประมาณทั้งหมด</h3>
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-sky-50">
                                <tr>
                                    {headers.map(h => (
                                        <th key={h} className="px-3 py-3 text-left text-xs font-bold text-sky-700 uppercase tracking-wider">{h}</th>
                                    ))}
                                    <th className="px-3 py-3 text-center text-xs font-bold text-sky-700 uppercase tracking-wider"></th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                                {data[SHEET_NAMES.BUDGET_ALLOCATION].map((item, index) => (
                                    <tr key={item.id || index} className="hover:bg-sky-50">
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-500">{item['แผนงาน']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-500">{item['ผลผลิต/โครงการ']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-500">{item['กิจกรรมหลัก']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm font-medium text-sky-700">{item['โครงการ']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-right font-semibold text-green-600">{new Intl.NumberFormat('th-TH').format(parseFloat(item['งบประมาณ']))}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-500">{item['รหัสโครงการ']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-500">{item['รหัสงบประมาณ']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-sky-600">{item['กลุ่มงาน']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-right text-sm font-medium">
                                            <button onClick={() => handleEdit(item)} className="text-indigo-600 hover:text-indigo-900 font-bold">แก้ไข</button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {data[SHEET_NAMES.BUDGET_ALLOCATION].length === 0 && <p className="text-center text-gray-500 mt-4">ยังไม่มีข้อมูลการจัดสรรงบประมาณ</p>}
                </div>
            </Card>
        );
    };

    const BudgetPlan = () => {
        const planData = processedData.budgetPlan;

        // Sort data: กลุ่มงาน -> ผลผลิต/โครงการ -> กิจกรรมหลัก -> โครงการ
        const sortedPlan = planData.sort((a, b) => {
            const groupA = a['กลุ่มงาน'] || '';
            const groupB = b['กลุ่มงาน'] || '';
            const outputA = a['ผลผลิต/โครงการ'] || '';
            const outputB = b['ผลผลิต/โครงการ'] || '';
            const activityA = a['กิจกรรมหลัก'] || '';
            const activityB = b['กิจกรรมหลัก'] || '';

            if (groupA < groupB) return -1;
            if (groupA > groupB) return 1;
            if (outputA < outputB) return -1;
            if (outputA > outputB) return 1;
            if (activityA < activityB) return -1;
            if (activityA > activityB) return 1;
            return 0;
        });

        // Totals
        const totalReceived = sortedPlan.reduce((sum, item) => sum + (parseFloat(item['งบประมาณที่ได้รับ']) || 0), 0);
        const totalSpent = sortedPlan.reduce((sum, item) => sum + (parseFloat(item['งบประมาณใช้จริง']) || 0), 0);
        const totalRemaining = totalReceived - totalSpent;

        const headers = [
            'กลุ่มงาน', 'ผลผลิต/โครงการ', 'กิจกรรมหลัก', 'โครงการ', 'รหัสโครงการ',
            'งบประมาณที่ได้รับ', 'งบประมาณใช้จริง', 'งบประมาณคงเหลือ'
        ];

        return (
            <Card title="แผนงบประมาณและการติดตาม">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    <InfoBox title="งบประมาณที่ได้รับทั้งหมด" value={totalReceived} color="bg-sky-600" />
                    <InfoBox title="งบประมาณใช้จริงรวม" value={totalSpent} color="bg-orange-500" />
                    <InfoBox title="งบประมาณคงเหลือรวม" value={totalRemaining} color="bg-green-600" />
                </div>
                
                <div className="overflow-x-auto border rounded-xl shadow-md">
                    <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-sky-100 sticky top-0">
                            <tr>
                                {headers.map(h => (
                                    <th key={h} className="px-3 py-3 text-left text-xs font-bold text-sky-800 uppercase tracking-wider">{h}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-100">
                            {sortedPlan.map((item, index) => {
                                const received = parseFloat(item['งบประมาณที่ได้รับ']) || 0;
                                const spent = parseFloat(item['งบประมาณใช้จริง']) || 0;
                                const remaining = received - spent;
                                const spentPercentage = received > 0 ? (spent / received) * 100 : 0;
                                
                                return (
                                    <tr key={item.id || index} className="hover:bg-sky-50">
                                        <td className="px-3 py-3 whitespace-nowrap text-sm font-medium text-sky-700">{item['กลุ่มงาน']}</td>
                                        <td className="px-3 py-3 text-xs text-gray-700">{item['ผลผลิต/โครงการ']}</td>
                                        <td className="px-3 py-3 text-xs text-gray-700">{item['กิจกรรมหลัก']}</td>
                                        <td className="px-3 py-3 text-sm font-semibold text-gray-800">{item['โครงการ']}</td>
                                        <td className="px-3 py-3 text-xs text-gray-500">{item['รหัสโครงการ']}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-right font-bold text-green-700">{new Intl.NumberFormat('th-TH').format(received)}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-right font-bold text-orange-600">{new Intl.NumberFormat('th-TH').format(spent)}</td>
                                        <td className="px-3 py-3 whitespace-nowrap text-sm text-right font-bold" style={{ color: remaining < 0 ? '#ef4444' : '#10b981' }}>
                                            {new Intl.NumberFormat('th-TH').format(remaining)}
                                            <div className="w-16 h-1 bg-gray-200 rounded-full mt-1 overflow-hidden ml-auto" title={`ใช้ไป ${spentPercentage.toFixed(1)}%`}>
                                                <div 
                                                    className="h-full rounded-full" 
                                                    style={{ width: `${Math.min(spentPercentage, 100)}%`, backgroundColor: spentPercentage > 80 ? '#ef4444' : '#22c55e' }}
                                                ></div>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                {planData.length === 0 && <p className="text-center text-gray-500 mt-4">ยังไม่มีข้อมูลการจัดสรรงบประมาณในระบบ</p>}
            </Card>
        );
    };

    const BudgetControl = () => {
        const [form, setForm] = useState({
            'โครงการ': '',
            'กิจกรรมที่ดำเนินการ': '',
            'กลุ่มงาน': '',
            'ผูกพัน/ตัดงบ': '',
            'งบประมาณใช้จริง': '',
            'หมวดค่าใช้จ่าย': '',
            'คงเหลือ': 0, // Calculated field
            'id': ''
        });

        const projectOptions = processedData.budgetPlan.map(p => p['โครงการ']).filter((v, i, a) => a.indexOf(v) === i);
        const selectedProject = processedData.budgetPlan.find(p => p['โครงการ'] === form['โครงการ']);
        const allocation = selectedProject ? (parseFloat(selectedProject['งบประมาณที่ได้รับ']) || 0) : 0;
        const totalSpent = selectedProject ? (parseFloat(selectedProject['งบประมาณใช้จริง']) || 0) : 0;
        const remainingBudget = allocation - totalSpent;

        useEffect(() => {
            const commitment = parseFloat(form['ผูกพัน/ตัดงบ']) || 0;
            const spent = parseFloat(form['งบประมาณใช้จริง']) || 0;
            setForm(prev => ({ ...prev, 'คงเหลือ': commitment - spent }));
        }, [form['ผูกพัน/ตัดงบ'], form['งบประมาณใช้จริง']]);

        const handleChange = (e) => {
            const { name, value } = e.target;
            let newForm = { ...form, [name]: value };

            // Auto-fill group when project is selected
            if (name === 'โครงการ' && selectedProject) {
                newForm['กลุ่มงาน'] = selectedProject['กลุ่มงาน'];
            }
            
            setForm(newForm);
        };

        const handleSave = (e) => {
            e.preventDefault();
            const controlData = {
                ...form,
                'ผูกพัน/ตัดงบ': parseFloat(form['ผูกพัน/ตัดงบ']) || 0,
                'งบประมาณใช้จริง': parseFloat(form['งบประมาณใช้จริง']) || 0,
                'id': form.id || crypto.randomUUID()
            };
            
            if (controlData['ผูกพัน/ตัดงบ'] < controlData['งบประมาณใช้จริง']) {
                 setError('งบประมาณใช้จริงไม่ควรเกินงบผูกพัน/ตัดงบ');
                 return;
            }

            handleSubmit(SHEET_NAMES.BUDGET_CONTROL, controlData, form.id ? 'update' : 'add');
            // Reset form
            setForm({ 'โครงการ': '', 'กิจกรรมที่ดำเนินการ': '', 'กลุ่มงาน': '', 'ผูกพัน/ตัดงบ': '', 'งบประมาณใช้จริง': '', 'หมวดค่าใช้จ่าย': '', 'คงเหลือ': 0, 'id': '' });
        };
        
        const handleEdit = (item) => {
            setForm(item);
            setMessage('กำลังแก้ไขรายการคุมงบประมาณ');
        };

        const controlView = processedData.controlView;
        const groupedControl = controlView.reduce((acc, item) => {
            const group = item.group;
            if (!acc[group]) acc[group] = [];
            acc[group].push(item);
            return acc;
        }, {});

        const controlHeaders = ['กิจกรรมที่ดำเนินการ', 'ผูกพัน/ตัดงบ', 'งบประมาณใช้จริง', 'คงเหลือ', 'หมวดค่าใช้จ่าย', 'timestamp', ''];
        
        return (
            <Card title={`คุมงบประมาณ ${form.id ? '(กำลังแก้ไข)' : '(เพิ่มรายการใหม่)'}`}>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <CustomDropdown
                        label="โครงการ"
                        name="โครงการ"
                        value={form['โครงการ']}
                        options={projectOptions}
                        onChange={handleChange}
                        required
                    />
                    <div className="flex flex-col">
                        <label className="text-sm font-medium text-gray-700 mb-1">กิจกรรมที่ดำเนินการ <span className="text-red-500">*</span></label>
                        <input type="text" name="กิจกรรมที่ดำเนินการ" value={form['กิจกรรมที่ดำเนินการ']} onChange={handleChange} required className="p-2 border rounded-lg focus:ring-sky-500 focus:border-sky-500"/>
                    </div>
                    <CustomDropdown
                        label="กลุ่มงาน"
                        name="กลุ่มงาน"
                        value={form['กลุ่มงาน']}
                        options={WORKGROUP_OPTIONS}
                        onChange={handleChange}
                        required
                    />
                    <div className="flex flex-col">
                        <label className="text-sm font-medium text-gray-700 mb-1">ผูกพัน/ตัดงบ (บาท) <span className="text-red-500">*</span></label>
                        <input type="number" step="1" min="0" name="ผูกพัน/ตัดงบ" value={form['ผูกพัน/ตัดงบ']} onChange={handleChange} required className="p-2 border rounded-lg focus:ring-sky-500 focus:border-sky-500"/>
                    </div>
                    <div className="flex flex-col">
                        <label className="text-sm font-medium text-gray-700 mb-1">งบประมาณใช้จริง (บาท) <span className="text-red-500">*</span></label>
                        <input type="number" step="1" min="0" name="งบประมาณใช้จริง" value={form['งบประมาณใช้จริง']} onChange={handleChange} required className="p-2 border rounded-lg focus:ring-sky-500 focus:border-sky-500"/>
                    </div>
                    <div className="flex flex-col">
                        <label className="text-sm font-medium text-gray-700 mb-1">คงเหลือ (บาท)</label>
                        <input type="text" disabled value={new Intl.NumberFormat('th-TH').format(form['คงเหลือ'])} className="p-2 border rounded-lg bg-gray-100 text-gray-600 font-bold"/>
                    </div>
                    <CustomDropdown
                        label="หมวดค่าใช้จ่าย"
                        name="หมวดค่าใช้จ่าย"
                        value={form['หมวดค่าใช้จ่าย']}
                        options={EXPENSE_CATEGORIES}
                        onChange={handleChange}
                        required
                    />
                    <div className="lg:col-span-3 mt-2 flex space-x-2">
                        <button type="submit" disabled={loading || !form['โครงการ'] || !form['กลุ่มงาน']} className="flex-1 bg-sky-600 text-white py-2 rounded-lg font-bold hover:bg-sky-700 transition duration-200 disabled:opacity-50">
                            {loading ? 'กำลังบันทึก...' : form.id ? 'อัปเดตรายการ' : 'บันทึกคุมงบประมาณ'}
                        </button>
                         {form.id && (
                            <button type="button" onClick={() => setForm({ 'โครงการ': '', 'กิจกรรมที่ดำเนินการ': '', 'กลุ่มงาน': '', 'ผูกพัน/ตัดงบ': '', 'งบประมาณใช้จริง': '', 'หมวดค่าใช้จ่าย': '', 'คงเหลือ': 0, 'id': '' })} className="px-4 bg-gray-400 text-white py-2 rounded-lg font-bold hover:bg-gray-500 transition duration-200">
                                ยกเลิกแก้ไข
                            </button>
                        )}
                    </div>
                </div>

                {/* Summary Table by Workgroup */}
                <div className="mt-8 border-t pt-4">
                    <h3 className="text-lg font-semibold text-sky-800 mb-3">ตารางสรุปข้อมูลการคุมงบประมาณแยกตามกลุ่มงาน</h3>
                    {Object.keys(groupedControl).length === 0 && <p className="text-center text-gray-500 mt-4">ยังไม่มีข้อมูลการคุมงบประมาณ</p>}
                    
                    {Object.entries(groupedControl).map(([groupName, projects]) => {
                        const groupProjects = projects.filter((v, i, a) => a.findIndex(t => t['โครงการ'] === v['โครงการ']) === i); // Unique projects in group
                        
                        return (
                            <div key={groupName} className="mb-8 border border-sky-200 rounded-xl overflow-hidden">
                                <h4 className="p-3 bg-sky-500 text-white font-bold text-lg">{groupName}</h4>
                                {groupProjects.map((project, projIndex) => {
                                    const totalAllocated = project.allocated;
                                    const details = project.details;
                                    const projectTotalSpent = project.spent;
                                    const projectRemaining = project.remaining;
                                    const spentPercentage = totalAllocated > 0 ? (projectTotalSpent / totalAllocated) * 100 : 0;

                                    return (
                                        <div key={project['โครงการ'] + projIndex} className="p-4 bg-white border-b last:border-b-0">
                                            <div className="font-extrabold text-sky-800 text-base mb-2 flex justify-between items-center">
                                                <span>โครงการ: {project['โครงการ']}</span>
                                                <span className={`text-sm px-2 py-1 rounded-full ${spentPercentage > 80 ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'}`}>
                                                    ใช้จ่าย: {spentPercentage.toFixed(1)}%
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-4 gap-4 text-sm text-gray-700 mb-3 border-b pb-2">
                                                <span><span className="font-semibold">งบที่ได้รับ:</span> {new Intl.NumberFormat('th-TH').format(totalAllocated)}</span>
                                                <span><span className="font-semibold">งบที่ใช้ไป:</span> {new Intl.NumberFormat('th-TH').format(projectTotalSpent)}</span>
                                                <span><span className="font-semibold">งบคงเหลือ:</span> <span style={{ color: projectRemaining < 0 ? '#ef4444' : '#10b981' }}>{new Intl.NumberFormat('th-TH').format(projectRemaining)}</span></span>
                                                <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                                                    <div className="h-full" style={{ width: `${Math.min(spentPercentage, 100)}%`, backgroundColor: spentPercentage > 80 ? '#ef4444' : '#22c55e' }}></div>
                                                </div>
                                            </div>

                                            {/* Details Table */}
                                            <div className="overflow-x-auto">
                                                <table className="min-w-full text-xs">
                                                    <thead className="bg-gray-50">
                                                        <tr>
                                                            {controlHeaders.map(h => (<th key={h} className="px-2 py-1 text-left font-bold text-gray-700">{h === '' ? 'แก้ไข' : h}</th>))}
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {details.map((detail, detailIndex) => (
                                                            <tr key={detail.id || detailIndex} className="border-t hover:bg-gray-50">
                                                                <td className="px-2 py-1">{detail['กิจกรรมที่ดำเนินการ']}</td>
                                                                <td className="px-2 py-1 text-right">{new Intl.NumberFormat('th-TH').format(parseFloat(detail['ผูกพัน/ตัดงบ']) || 0)}</td>
                                                                <td className="px-2 py-1 text-right">{new Intl.NumberFormat('th-TH').format(parseFloat(detail['งบประมาณใช้จริง']) || 0)}</td>
                                                                <td className="px-2 py-1 text-right font-medium" style={{ color: (parseFloat(detail['คงเหลือ']) || 0) < 0 ? '#ef4444' : '#10b981' }}>
                                                                    {new Intl.NumberFormat('th-TH').format(parseFloat(detail['คงเหลือ']) || 0)}
                                                                </td>
                                                                <td className="px-2 py-1 text-gray-500">{detail['หมวดค่าใช้จ่าย']}</td>
                                                                <td className="px-2 py-1 text-gray-400 text-[10px]">{detail.timestamp}</td>
                                                                <td className="px-2 py-1 text-right">
                                                                    <button onClick={() => handleEdit(detail)} className="text-xs text-indigo-600 hover:text-indigo-800">แก้ไข</button>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>
            </Card>
        );
    };

    const Dashboard = () => {
        const { group: groupSummary, plan: planSummary } = processedData.summaries;
        const totalReceived = Object.values(groupSummary).reduce((sum, s) => sum + s.allocated, 0);

        const renderBarChart = (summaryData, title) => (
            <div className="mt-4">
                <h4 className="text-lg font-semibold mb-3 text-sky-700">{title}</h4>
                <div className="space-y-4">
                    {Object.entries(summaryData).map(([key, data]) => {
                        const percentReceived = totalReceived > 0 ? (data.allocated / totalReceived) * 100 : 0;
                        const percentSpent = data.allocated > 0 ? (data.spent / data.allocated) * 100 : 0;

                        return (
                            <div key={key} className="p-3 bg-sky-50 rounded-lg shadow-sm">
                                <h5 className="font-bold text-gray-800 mb-2">{key}</h5>
                                <div className="text-sm text-gray-600 mb-1 flex justify-between">
                                    <span>งบที่ได้รับ: <span className="font-bold text-sky-600">{new Intl.NumberFormat('th-TH').format(data.allocated)}</span> บาท</span>
                                    <span>ใช้ไป: <span className="font-bold text-orange-600">{new Intl.NumberFormat('th-TH').format(data.spent)}</span> บาท</span>
                                </div>
                                {/* Progress Bar for Spending */}
                                <div className="mt-1">
                                     <span className="text-xs text-gray-500">ใช้จ่ายรวม: {percentSpent.toFixed(1)}%</span>
                                     <div className="w-full h-3 bg-gray-200 rounded-full overflow-hidden">
                                        <div 
                                            className="h-full rounded-full transition-all duration-500" 
                                            style={{ width: `${Math.min(percentSpent, 100)}%`, backgroundColor: percentSpent > 80 ? '#ef4444' : '#2563eb' }}
                                        ></div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );

        return (
            <Card title="Dashboard สรุปงบประมาณ">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    <InfoBox title="งบประมาณที่ได้รับทั้งหมด" value={totalReceived} color="bg-sky-600" />
                    <InfoBox title="งบประมาณที่ใช้ไปรวม" value={Object.values(groupSummary).reduce((sum, s) => sum + s.spent, 0)} color="bg-orange-500" />
                    <InfoBox title="ร้อยละการใช้จ่ายรวม" value={totalReceived > 0 ? (Object.values(groupSummary).reduce((sum, s) => sum + s.spent, 0) / totalReceived) * 100 : 0} unit="%" color="bg-teal-500" />
                </div>
                
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {renderBarChart(planSummary, 'กราฟแยกตามแผนงาน (งบที่ได้รับ/ใช้ไป)')}
                    {renderBarChart(groupSummary, 'กราฟแยกตามกลุ่มงาน (งบที่ได้รับ/ใช้ไป)')}
                </div>
            </Card>
        );
    };
    
    // === Export Function ===

    const exportToExcel = (dataToExport, filename) => {
        if (!dataToExport || dataToExport.length === 0) {
            alert('ไม่มีข้อมูลสำหรับส่งออก');
            return;
        }

        // Clean data: remove functions, objects (like 'details' in control view), and keep only strings/numbers
        const cleanedData = dataToExport.map(row => {
            const newRow = {};
            for (const key in row) {
                if (typeof row[key] !== 'object' && typeof row[key] !== 'function') {
                    newRow[key] = row[key];
                }
            }
            return newRow;
        });

        // Simple CSV generation
        const header = Object.keys(cleanedData[0]).join(',');
        const rows = cleanedData.map(obj => 
            Object.values(obj).map(val => 
                `"${String(val).replace(/"/g, '""')}"`
            ).join(',')
        );

        const csvContent = [header, ...rows].join('\n');
        
        const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        if (link.download !== undefined) { 
            const url = URL.createObjectURL(blob);
            link.setAttribute("href", url);
            link.setAttribute("download", filename);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setMessage(`ส่งออกไฟล์ ${filename} สำเร็จ!`);
            setTimeout(() => setMessage(''), 5000);
        } else {
             setError('เบราว์เซอร์ของคุณไม่รองรับการส่งออกไฟล์อัตโนมัติ');
        }
    };
    
    const handleExport = () => {
        const dataMap = {
            'plan': processedData.budgetPlan,
            'control': processedData.controlView.flatMap(p => p.details.map(d => ({ ...d, 'กลุ่มงานโครงการหลัก': p['กลุ่มงาน'], 'โครงการหลัก': p['โครงการ'] }))),
        };
        const selectedData = dataMap[activeMenu] || [];
        const filename = `Budget_Export_${activeMenu}_${new Date().toISOString().slice(0, 10)}.csv`;
        exportToExcel(selectedData, filename);
    }
    
    // === Main Render ===

    const renderMenu = () => {
        switch (activeMenu) {
            case 'notice': return <AllocationNotice />;
            case 'allocation': return <BudgetAllocation />;
            case 'plan': return <BudgetPlan />;
            case 'control': return <BudgetControl />;
            case 'dashboard': return <Dashboard />;
            default: return <Dashboard />;
        }
    };

    return (
        // Load Prompt font via Google Fonts CDN and apply blue tone
        <div style={{ fontFamily: 'Prompt, sans-serif' }} className="min-h-screen bg-gray-50 p-4 sm:p-8 text-gray-800">
            <style dangerouslySetInnerHTML={{__html: `
                @import url('https://fonts.googleapis.com/css2?family=Prompt:wght@300;400;500;700;900&display=swap');
            `}} />

            <header className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8">
                <h1 className="text-3xl font-extrabold text-sky-800 mb-4 md:mb-0">
                    <LayoutDashboard size={30} className="inline mr-2 align-top" />
                    ระบบควบคุมงบประมาณ
                </h1>
                <button
                    onClick={handleExport}
                    disabled={activeMenu !== 'plan' && activeMenu !== 'control'}
                    className={`flex items-center space-x-2 px-4 py-2 rounded-lg font-bold transition duration-200 ${
                        activeMenu === 'plan' || activeMenu === 'control' 
                        ? 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-md' 
                        : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                    }`}
                    title="ส่งออกข้อมูลในตารางนี้เป็น Excel (CSV)"
                >
                    <Download size={18} />
                    <span>ส่งออกข้อมูล {activeMenu === 'plan' ? 'แผนงบ' : activeMenu === 'control' ? 'คุมงบ' : ''} (Excel)</span>
                </button>
            </header>

            <div className="flex flex-col lg:flex-row gap-8">
                {/* Sidebar Navigation */}
                <nav className="lg:w-64 w-full bg-sky-800 p-4 rounded-xl shadow-2xl h-fit lg:sticky lg:top-8">
                    <h3 className="text-lg font-bold text-white mb-4 border-b border-sky-600 pb-2">เมนูหลัก</h3>
                    <div className="flex lg:flex-col flex-wrap gap-2">
                        {NAV_ITEMS.map(item => (
                            <NavItem key={item.id} id={item.id} label={item.label} Icon={item.icon} />
                        ))}
                    </div>
                </nav>

                {/* Main Content Area */}
                <main className="flex-1 w-full">
                    {/* Status/Error Messages */}
                    {loading && (
                        <div className="p-3 mb-4 bg-yellow-100 text-yellow-800 rounded-lg shadow-md font-medium flex items-center">
                            <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-yellow-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                            กำลังโหลด/บันทึกข้อมูล...
                        </div>
                    )}
                    {error && (
                        <div className="p-3 mb-4 bg-red-100 text-red-800 rounded-lg shadow-md font-medium">
                            <span className="font-bold">Error:</span> {error}
                        </div>
                    )}
                    {message && !error && (
                        <div className="p-3 mb-4 bg-green-100 text-green-800 rounded-lg shadow-md font-medium">
                            <span className="font-bold">สำเร็จ:</span> {message}
                        </div>
                    )}
                    
                    {/* Render current menu */}
                    {renderMenu()}
                </main>
            </div>
        </div>
    );
};

export default App;
