import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

export default function Register() {
  const navigate = useNavigate();
  const [psaDdo, setPsaDdo] = useState('');
  const [psaDdoCode, setPsaDdoCode] = useState('');
  const [address, setAddress] = useState('');
  const [repName, setRepName] = useState('');
  const designation = 'Sr. Accounts Officer';
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [ddoList, setDdoList] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [showCodeDropdown, setShowCodeDropdown] = useState(false);
  const [registeredToken, setRegisteredToken] = useState(null);
  const [existingTokens, setExistingTokens] = useState([]);
  const [tableSortOrder, setTableSortOrder] = useState('token_desc');
  const [tableSearchTerm, setTableSearchTerm] = useState('');

  const extractTokenNum = (val) => {
    if (!val) return 0;
    const match = String(val).match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
  };

  // Token Number column and representative state
  const [tokenInfo, setTokenInfo] = useState({
    tokens: [],
    representatives: [],
    next_token_number: ''
  });
  const [selectedTokenOption, setSelectedTokenOption] = useState('NEW');
  const [selectedRepValue, setSelectedRepValue] = useState('');
  const [isNewRep, setIsNewRep] = useState(true);

  // Pension Case auto-fetch state (from Excel/database table pension_cases)
  const [pensionCasesList, setPensionCasesList] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [isNewPensioner, setIsNewPensioner] = useState(false);
  const [isCaseFileSkipped, setIsCaseFileSkipped] = useState(false);
  const [showTallyBreakdown, setShowTallyBreakdown] = useState(false);
  const [pnsnrName, setPnsnrName] = useState('');
  const [pnsnrDesignation, setPnsnrDesignation] = useState('');
  const [deptt, setDeptt] = useState('');
  const [secn, setSecn] = useState('');
  const [chg, setChg] = useState('');
  const [appNo, setAppNo] = useState('');
  const [fileId, setFileId] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [pnsnClass, setPnsnClass] = useState('');
  const [caseStatus, setCaseStatus] = useState('');
  const [isAutoFetched, setIsAutoFetched] = useState(false);
  const [pnsnrSearchMatch, setPnsnrSearchMatch] = useState(null);

  // Fetch DDO master list on mount
  useEffect(() => {
    const fetchDdos = async () => {
      try {
        const response = await axios.get('/api/auth/ddos');
        setDdoList(response.data);
      } catch (err) {
        console.error('Error fetching DDO list:', err);
        setDdoList([]);
      }
    };
    fetchDdos();
  }, []);

  // Fetch existing tokens, representatives, and pension cases for a PSA/DDO
  const fetchPsaContext = React.useCallback(async (psaNameVal, psaCodeVal) => {
    if (!psaNameVal && !psaCodeVal) {
      setExistingTokens([]);
      setTokenInfo({ tokens: [], representatives: [], next_token_number: '' });
      setPensionCasesList([]);
      setSelectedTokenOption('NEW');
      setIsNewRep(true);
      setSelectedRepValue('');
      return;
    }
    try {
      const queryParams = [];
      if (psaNameVal) queryParams.push(`psa_name=${encodeURIComponent(psaNameVal)}`);
      if (psaCodeVal) queryParams.push(`psa_code=${encodeURIComponent(psaCodeVal)}`);
      const res = await axios.get(`/api/tokens/by-psa?${queryParams.join('&')}`);

      const data = res.data || {};
      const tokens = data.tokens || (Array.isArray(data) ? data : []);
      const representatives = data.representatives || [];
      const nextToken = data.next_token_number || '';
      const allEntries = (data.all_entries && data.all_entries.length > 0) ? data.all_entries : tokens;

      const sortedInitial = [...allEntries].sort((a, b) => {
        const numA = extractTokenNum(a.token_number);
        const numB = extractTokenNum(b.token_number);
        if (numB !== numA) return numB - numA;
        const cmp = (b.token_number || '').localeCompare(a.token_number || '');
        if (cmp !== 0) return cmp;
        return (b.entry_id || b.id || 0) - (a.entry_id || a.id || 0);
      });

      setExistingTokens(sortedInitial);
      setTokenInfo({
        tokens,
        representatives,
        next_token_number: nextToken
      });

      setIsNewRep(true);
      setSelectedRepValue('NEW_ENTRY');

      try {
        const caseRes = await axios.get(`/api/tokens/pension-cases?${queryParams.join('&')}`);
        setPensionCasesList(caseRes.data || []);
      } catch (caseErr) {
        console.error('Error fetching pension cases:', caseErr);
        setPensionCasesList([]);
      }
    } catch (err) {
      console.error('Error fetching existing tokens:', err);
    }
  }, []);

  useEffect(() => {
    const delayDebounce = setTimeout(() => {
      setSelectedTokenOption('NEW');
      fetchPsaContext(psaDdo, psaDdoCode);
    }, 300);
    return () => clearTimeout(delayDebounce);
  }, [psaDdo, psaDdoCode, fetchPsaContext]);

  const [services, setServices] = useState({
    PENSION: false,
    ACCOUNTS: false,
    GPF: false
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const sortedAndFilteredEntries = React.useMemo(() => {
    let list = [...existingTokens];
    if (tableSearchTerm.trim()) {
      const q = tableSearchTerm.toLowerCase().trim();
      list = list.filter(item =>
        (item.token_number || '').toLowerCase().includes(q) ||
        (item.rep_name || '').toLowerCase().includes(q) ||
        (item.mobile || '').toLowerCase().includes(q) ||
        (item.status || '').toLowerCase().includes(q) ||
        (item.pnsnr_name || '').toLowerCase().includes(q) ||
        (item.app_no || '').toLowerCase().includes(q)
      );
    }

    return list.sort((a, b) => {
      const numA = extractTokenNum(a.token_number);
      const numB = extractTokenNum(b.token_number);

      if (tableSortOrder === 'token_desc') {
        if (numB !== numA) return numB - numA;
        const cmp = (b.token_number || '').localeCompare(a.token_number || '');
        if (cmp !== 0) return cmp;
        return (b.entry_id || b.id || 0) - (a.entry_id || a.id || 0);
      }
      if (tableSortOrder === 'token_asc') {
        if (numA !== numB) return numA - numB;
        const cmp = (a.token_number || '').localeCompare(b.token_number || '');
        if (cmp !== 0) return cmp;
        return (a.entry_id || a.id || 0) - (b.entry_id || b.id || 0);
      }
      if (tableSortOrder === 'date_desc') {
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        if (dateB !== dateA) return dateB - dateA;
        return (b.entry_id || b.id || 0) - (a.entry_id || a.id || 0);
      }
      if (tableSortOrder === 'date_asc') {
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        if (dateA !== dateB) return dateA - dateB;
        return (a.entry_id || a.id || 0) - (b.entry_id || b.id || 0);
      }
      return 0;
    });
  }, [existingTokens, tableSearchTerm, tableSortOrder]);

  const handleServiceChange = (serviceName) => {
    setServices(prev => ({
      ...prev,
      [serviceName]: !prev[serviceName]
    }));
  };

  const handleTokenSelectChange = (e) => {
    const val = e.target.value;
    setSelectedTokenOption(val);
  };

  const handleRepresentativeSelectChange = (e) => {
    const val = e.target.value;
    setSelectedRepValue(val);
    if (val === 'NEW_ENTRY') {
      setIsNewRep(true);
      setRepName('');
      setMobile('');
      setEmail('');
    } else if (val === '') {
      setIsNewRep(false);
      setRepName('');
      setMobile('');
      setEmail('');
    } else {
      setIsNewRep(false);
      const foundRep = (tokenInfo.representatives || []).find(r => r.rep_name === val);
      if (foundRep) {
        setRepName(foundRep.rep_name);
        setMobile(foundRep.mobile || '');
        setEmail(foundRep.email || '');
      } else {
        setRepName(val);
      }
    }
  };

  // Separate available cases (not registered yet) from already registered ones
  const availableCases = React.useMemo(() => {
    return pensionCasesList.filter(c => !c.registered_token_no);
  }, [pensionCasesList]);

  const registeredCases = React.useMemo(() => {
    return pensionCasesList.filter(c => Boolean(c.registered_token_no));
  }, [pensionCasesList]);

  // Handle explicit Skip Case File action
  const handleSkipCaseFile = () => {
    setIsCaseFileSkipped(true);
    setSelectedCaseId('SKIP_CASE');
    setIsNewPensioner(false);
    setPnsnrName('');
    setPnsnrDesignation('');
    setDeptt('');
    setSecn('');
    setChg('');
    setAppNo('');
    setFileId('');
    setReturnDate('');
    setPnsnClass('');
    setCaseStatus('');
    setIsAutoFetched(false);
    setPnsnrSearchMatch(null);
  };

  const handleUnskipCaseFile = () => {
    setIsCaseFileSkipped(false);
    setSelectedCaseId('');
  };

  // Handle Pensioner Selection from Database Dropdown
  const handleCaseSelectChange = (caseIdOrOption) => {
    setSelectedCaseId(caseIdOrOption);
    if (caseIdOrOption === 'SKIP_CASE') {
      handleSkipCaseFile();
    } else if (caseIdOrOption === 'NEW') {
      setIsCaseFileSkipped(false);
      setIsNewPensioner(true);
      setPnsnrName('');
      setPnsnrDesignation('');
      setDeptt('');
      setSecn('');
      setChg('');
      setAppNo('');
      setFileId('');
      setReturnDate('');
      setPnsnClass('');
      setCaseStatus('');
      setIsAutoFetched(false);
      setPnsnrSearchMatch(null);
    } else if (!caseIdOrOption) {
      setIsCaseFileSkipped(false);
      setIsNewPensioner(false);
      setPnsnrName('');
      setPnsnrDesignation('');
      setDeptt('');
      setSecn('');
      setChg('');
      setAppNo('');
      setFileId('');
      setReturnDate('');
      setPnsnClass('');
      setCaseStatus('');
      setIsAutoFetched(false);
      setPnsnrSearchMatch(null);
    } else {
      setIsCaseFileSkipped(false);
      const found = availableCases.find(c => String(c.id) === String(caseIdOrOption)) || pensionCasesList.find(c => String(c.id) === String(caseIdOrOption));
      if (found) {
        setIsNewPensioner(false);
        setPnsnrName(found.pnsnr_name || '');
        setPnsnrDesignation(found.pnsnr_designation || found.designation || '');
        setDeptt(found.deptt || '');
        setSecn(found.secn || '');
        setChg(found.chg || '');
        setAppNo(found.app_no || '');
        setFileId(found.file_id || '');
        setReturnDate(found.return_date || '');
        setPnsnClass(found.pnsn_class || '');
        setCaseStatus(found.case_status || found.status || '');
        setIsAutoFetched(true);
        setPnsnrSearchMatch(null);
        // Automatically check PENSION service when a pensioner case is selected
        setServices(prev => ({ ...prev, PENSION: true }));
        // If official email is empty and case has an email, prefill it
        if (!email && found.email) {
          setEmail(found.email);
        }
      }
    }
  };

  // Handle manual pensioner name input and check for DB match
  const handlePnsnrNameInput = (val) => {
    setPnsnrName(val);
    if (!val || val.trim().length < 2) {
      setPnsnrSearchMatch(null);
      return;
    }
    const match = pensionCasesList.find(c =>
      c.pnsnr_name && c.pnsnr_name.toLowerCase().includes(val.trim().toLowerCase())
    );
    if (match) {
      setPnsnrSearchMatch(match);
    } else {
      setPnsnrSearchMatch(null);
    }
  };

  const applyMatchedCase = (match) => {
    setSelectedCaseId(String(match.id));
    setIsNewPensioner(false);
    setPnsnrName(match.pnsnr_name || '');
    setPnsnrDesignation(match.pnsnr_designation || match.designation || '');
    setDeptt(match.deptt || '');
    setSecn(match.secn || '');
    setChg(match.chg || '');
    setAppNo(match.app_no || '');
    setFileId(match.file_id || '');
    setReturnDate(match.return_date || '');
    setPnsnClass(match.pnsn_class || '');
    setCaseStatus(match.case_status || match.status || '');
    setIsAutoFetched(true);
    setPnsnrSearchMatch(null);
    setServices(prev => ({ ...prev, PENSION: true }));
    if (!email && match.email) {
      setEmail(match.email);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!psaDdo || !address || !repName || !mobile || !email) {
      setError('Please fill in all required fields marked with *');
      return;
    }

    if (mobile.trim().length !== 10) {
      setError('Mobile Number must be strictly 10 digits.');
      return;
    }

    const selectedServices = Object.keys(services).filter(k => services[k]);
    if (selectedServices.length === 0) {
      setError('Please select at least one required service.');
      return;
    }

    let tokenToSubmit = selectedTokenOption;

    setLoading(true);
    try {
      const payload = {
        psa_ddo: psaDdo,
        psa_ddo_code: psaDdoCode,
        address,
        rep_name: repName,
        designation,
        mobile,
        email,
        services: selectedServices,
        token_mode: selectedTokenOption === 'NEW' ? 'new' : 'existing',
        selected_token: tokenToSubmit,
        pnsnr_name: isCaseFileSkipped ? null : (pnsnrName?.trim() || null),
        pnsnr_designation: isCaseFileSkipped ? null : (pnsnrDesignation?.trim() || null),
        deptt: isCaseFileSkipped ? null : (deptt?.trim() || null),
        secn: isCaseFileSkipped ? null : (secn?.trim() || null),
        chg: isCaseFileSkipped ? null : (chg?.trim() || null),
        app_no: isCaseFileSkipped ? null : (appNo?.trim() || null),
        file_id: isCaseFileSkipped ? null : (fileId?.trim() || null),
        return_date: isCaseFileSkipped ? null : (returnDate?.trim() || null),
        pnsn_class: isCaseFileSkipped ? null : (pnsnClass?.trim() || null),
        case_status: isCaseFileSkipped ? null : (caseStatus?.trim() || null),
        password: 'default_ddo_password_2026' // Default fallback since form has no password field
      };

      const res = await axios.post('/api/auth/register', payload);
      setRegisteredToken(res.data.token_number || 'N/A');
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Registration failed. Server error.');
    } finally {
      setLoading(false);
    }
  };

  if (registeredToken) {
    return (
      <div className="flex-grow flex flex-col items-center justify-center py-10 px-4 w-full max-w-xl mx-auto">
        <div className="w-full bg-white rounded-2xl shadow-xl border border-gray-200 p-10 text-center relative z-10 glass-card">
          
          {/* Animated Success Badge */}
          <div className="w-20 h-20 bg-emerald-50 rounded-full border border-emerald-100 flex items-center justify-center mx-auto mb-6 shadow-sm">
            <svg className="w-10 h-10 text-emerald-600 animate-bounce" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <h2 className="text-2xl md:text-3xl font-extrabold text-govBlue font-serif mb-2">
            Token Generated Successfully!
          </h2>
          
          {/* Diamond decoration */}
          <div className="flex items-center justify-center my-3 text-govGold">
            <span className="text-sm">♦</span>
          </div>

          <p className="text-gray-600 text-sm font-semibold mb-6 max-w-sm mx-auto leading-relaxed">
            {selectedTokenOption !== 'NEW' ? (
              <span>
                New representative query was <strong>successfully clubbed</strong> under Token <strong className="font-mono text-govBlue">{registeredToken}</strong>. All entries under this token will be processed together at the allocated counter/table.
              </span>
            ) : (
              <span>Your support request has been registered in the SAMADHAN portal. Please keep this token number for tracking and feedback.</span>
            )}
          </p>

          {/* Token Box */}
          <div className="bg-slate-50 border border-gray-200 rounded-xl p-5 mb-8 max-w-xs mx-auto shadow-inner">
            <span className="block text-gray-500 text-[10px] md:text-xs font-bold uppercase tracking-widest mb-1.5">
              {selectedTokenOption !== 'NEW' ? 'Clubbed Under Token Number' : 'Your Token Number'}
            </span>
            <span className="text-3xl md:text-4xl font-extrabold text-govBlue font-mono tracking-wider">{registeredToken}</span>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            {/* Quick button to club another query under the same token/office */}
            <button
              onClick={() => {
                const prevToken = registeredToken;
                setRepName('');
                setMobile('');
                setEmail('');
                setPnsnrName('');
                setPnsnrDesignation('');
                setDeptt('');
                setSecn('');
                setChg('');
                setAppNo('');
                setFileId('');
                setReturnDate('');
                setPnsnClass('');
                setCaseStatus('');
                setSelectedCaseId('');
                setIsNewPensioner(false);
                setIsAutoFetched(false);
                setIsCaseFileSkipped(false);
                setShowTallyBreakdown(false);
                setPnsnrSearchMatch(null);
                setServices({
                  PENSION: false,
                  ACCOUNTS: false,
                  GPF: false
                });
                setSuccess('');
                setError('');
                setRegisteredToken(null);
                setSelectedTokenOption(prevToken);
                setIsNewRep(true);
                setSelectedRepValue('NEW_ENTRY');
                fetchPsaContext(psaDdo, psaDdoCode);
              }}
              className="bg-govGold hover:bg-amber-600 text-govBlue font-extrabold py-3.5 px-6 rounded-lg text-xs md:text-sm tracking-wider uppercase shadow hover:shadow-md transition duration-200 cursor-pointer"
            >
              + Club Another Query Under {registeredToken}
            </button>
            <button
              onClick={() => {
                setPsaDdo('');
                setPsaDdoCode('');
                setAddress('');
                setRepName('');
                setMobile('');
                setEmail('');
                setPnsnrName('');
                setPnsnrDesignation('');
                setDeptt('');
                setSecn('');
                setChg('');
                setAppNo('');
                setFileId('');
                setReturnDate('');
                setPnsnClass('');
                setCaseStatus('');
                setSelectedCaseId('');
                setIsNewPensioner(false);
                setIsAutoFetched(false);
                setIsCaseFileSkipped(false);
                setShowTallyBreakdown(false);
                setPnsnrSearchMatch(null);
                setPensionCasesList([]);
                setTokenInfo({ tokens: [], representatives: [], next_token_number: '' });
                setExistingTokens([]);
                setSelectedTokenOption('NEW');
                setIsNewRep(true);
                setSelectedRepValue('NEW_ENTRY');
                setServices({
                  PENSION: false,
                  ACCOUNTS: false,
                  GPF: false
                });
                setSuccess('');
                setError('');
                setRegisteredToken(null);
              }}
              className="bg-govBlue hover:bg-govBlue-dark text-white font-bold py-3.5 px-6 rounded-lg text-xs md:text-sm tracking-wider uppercase shadow hover:shadow-md transition duration-200 cursor-pointer"
            >
              New Office / New Token
            </button>
            <button
              onClick={() => navigate('/')}
              className="border-2 border-gray-300 hover:border-govBlue hover:text-govBlue text-gray-700 font-bold py-3 px-6 rounded-lg text-xs md:text-sm tracking-wider uppercase transition duration-200 cursor-pointer"
            >
              Back to Home
            </button>
          </div>

        </div>
      </div>
    );
  }

  const isPsaSelected = Boolean((psaDdo && psaDdo.trim()) || (psaDdoCode && psaDdoCode.trim()));

  return (
    <div className="flex-grow flex flex-col items-center justify-center py-10 px-4 w-full max-w-5xl mx-auto">
      
      {/* Registration card styled exactly like the mockup */}
      <div className="w-full bg-white rounded-2xl shadow-xl border border-gray-200 p-10 relative z-10 glass-card">
        
        {/* Title / Subtitle Header */}
        <div className="text-center mb-8 pb-5 border-b border-gray-100">
          <h2 className="text-3xl font-extrabold text-govBlue font-serif">
            REGISTRATION
          </h2>
          {/* Gold Diamond Ornament */}
          <div className="flex items-center justify-center my-2 text-govGold">
            <span className="text-xs">♦</span>
          </div>
          <p className="text-gray-500 text-xs font-semibold tracking-wider">
            Fill in the details below to register and access government services.
          </p>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mb-6 p-3.5 bg-red-50 border-l-4 border-red-500 text-red-700 text-xs md:text-sm rounded-lg flex items-start space-x-2">
            <svg className="w-4 h-4 mt-[2px] flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span className="font-bold">{error}</span>
          </div>
        )}
        {success && (
          <div className="mb-6 p-3.5 bg-emerald-50 border-l-4 border-emerald-500 text-emerald-700 text-xs md:text-sm rounded-lg flex items-start space-x-2">
            <svg className="w-4 h-4 mt-[2px] flex-shrink-0 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="font-bold">{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          
          {/* Part 1: PSA / DDO Selection + Token Number Column (Always Visible) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <label className="block text-govBlue text-xs font-bold uppercase tracking-wider mb-2">
                PSA / DDO <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={psaDdo}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPsaDdo(val);
                    const found = ddoList.find(d => d.PSA_NAME.toLowerCase() === val.trim().toLowerCase());
                    if (found) {
                      setPsaDdoCode(found.PSA_CODE || '');
                      setAddress(found.ADDRESS || '');
                    } else if (psaDdoCode && ddoList.some(d => d.PSA_CODE === psaDdoCode && d.PSA_NAME.toLowerCase() !== val.trim().toLowerCase())) {
                      setPsaDdoCode('');
                    }
                  }}
                  onFocus={() => setShowDropdown(true)}
                  onBlur={() => setTimeout(() => setShowDropdown(false), 250)}
                  placeholder="Select or type PSA / DDO"
                  className="w-full py-3 px-4 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-sm font-semibold text-gray-800"
                  required
                />
                
                {showDropdown && (
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-gray-300 rounded-lg shadow-lg z-50 max-h-60 overflow-y-auto w-full">
                    {ddoList
                      .filter(d => d.PSA_NAME.toLowerCase().includes(psaDdo.toLowerCase()))
                      .map((d, idx) => (
                        <div
                          key={idx}
                          onClick={() => {
                            setPsaDdo(d.PSA_NAME);
                            setPsaDdoCode(d.PSA_CODE || '');
                            setAddress(d.ADDRESS || '');
                            setShowDropdown(false);
                          }}
                          className="group px-4 py-2.5 hover:bg-govBlue hover:text-white cursor-pointer text-xs md:text-sm font-semibold text-gray-800 transition duration-100 whitespace-normal text-left"
                        >
                          <div className="font-semibold">{d.PSA_NAME}</div>
                          {d.PSA_CODE && (
                            <div className="text-[11px] text-gray-400 group-hover:text-blue-100 font-mono">
                              Code: {d.PSA_CODE}
                            </div>
                          )}
                        </div>
                      ))}
                    {ddoList.filter(d => d.PSA_NAME.toLowerCase().includes(psaDdo.toLowerCase())).length === 0 && (
                      <div className="px-4 py-2.5 text-gray-500 text-xs md:text-sm italic text-left">
                        No matching PSA found. Type manually to register a new one.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-govBlue text-xs font-bold uppercase tracking-wider mb-2">
                PSA / DDO Code <span className="text-gray-400 font-normal">(if any)</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={psaDdoCode}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPsaDdoCode(val);
                    const found = ddoList.find(d => (d.PSA_CODE || '').toLowerCase() === val.trim().toLowerCase());
                    if (found) {
                      setPsaDdo(found.PSA_NAME);
                      setAddress(found.ADDRESS || '');
                    }
                  }}
                  onFocus={() => setShowCodeDropdown(true)}
                  onBlur={() => setTimeout(() => setShowCodeDropdown(false), 250)}
                  placeholder="Select or enter PSA / DDO Code"
                  className="w-full py-3 px-4 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-sm font-semibold text-gray-800"
                />
                {showCodeDropdown && (
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-gray-300 rounded-lg shadow-lg z-50 max-h-60 overflow-y-auto w-full">
                    {ddoList
                      .filter(d => (d.PSA_CODE || '').toLowerCase().includes(psaDdoCode.toLowerCase()))
                      .slice(0, 40)
                      .map((d, idx) => (
                        <div
                          key={idx}
                          onClick={() => {
                            setPsaDdo(d.PSA_NAME);
                            setPsaDdoCode(d.PSA_CODE || '');
                            setAddress(d.ADDRESS || '');
                            setShowCodeDropdown(false);
                          }}
                          className="group px-4 py-2.5 hover:bg-govBlue hover:text-white cursor-pointer text-xs md:text-sm font-semibold text-gray-800 transition duration-100 whitespace-normal text-left flex justify-between items-center"
                        >
                          <span className="font-mono font-bold text-govBlue group-hover:text-white">{d.PSA_CODE}</span>
                          <span className="text-[11px] text-gray-500 group-hover:text-blue-100 truncate max-w-[200px] ml-2">{d.PSA_NAME}</span>
                        </div>
                      ))}
                    {ddoList.filter(d => (d.PSA_CODE || '').toLowerCase().includes(psaDdoCode.toLowerCase())).length === 0 && (
                      <div className="px-4 py-2.5 text-gray-500 text-xs md:text-sm italic text-left">
                        No matching PSA Code found.
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Token Number Column (Always Visible) */}
            <div>
              <label className="block text-govBlue text-xs font-bold uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>Token Number <span className="text-red-500">*</span></span>
                {isPsaSelected && tokenInfo.tokens && tokenInfo.tokens.length > 0 ? (
                  <span className="text-[10px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded font-bold border border-blue-200">
                    {tokenInfo.tokens.length} issued
                  </span>
                ) : isPsaSelected ? (
                  <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-0.5 rounded font-bold">
                    New Office
                  </span>
                ) : (
                  <span className="text-[10px] text-gray-400 bg-gray-100 px-2 py-0.5 rounded font-medium">
                    Office Required
                  </span>
                )}
              </label>
              
              <div className="relative">
                <select
                  value={selectedTokenOption}
                  onChange={handleTokenSelectChange}
                  disabled={!isPsaSelected}
                  className={`w-full py-3 px-3 rounded-lg border text-sm font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-govBlue/45 ${
                    !isPsaSelected ? 'bg-gray-50 border-gray-200 cursor-not-allowed text-gray-400' : 'bg-white border-gray-300'
                  }`}
                >
                  <option value="NEW">
                    ➕ Allot New Token Number {tokenInfo.next_token_number ? `(${tokenInfo.next_token_number})` : ''}
                  </option>
                  {isPsaSelected && tokenInfo.tokens && tokenInfo.tokens.length > 0 && (
                    <optgroup label="Issued Tokens — Select to Club New Entry under that Token">
                      {tokenInfo.tokens.map((tk) => (
                        <option key={tk.token_number} value={tk.token_number}>
                          🔗 Club with {tk.token_number} [{tk.rep_names_str || tk.rep_name || 'No Name'}] ({tk.entry_count || 1} {(tk.entry_count || 1) > 1 ? 'queries' : 'query'})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="mt-1.5 text-[11px]">
                {!isPsaSelected ? (
                  <span className="text-gray-400 font-medium">Select a PSA / DDO or Code above to see tokens</span>
                ) : selectedTokenOption === 'NEW' ? (
                  <span className="text-emerald-700 font-semibold flex items-center">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1.5"></span>
                    Next token to be alloted: <strong className="ml-1 font-mono">{tokenInfo.next_token_number || 'Next'}</strong>
                  </span>
                ) : (
                  <span className="text-blue-700 font-semibold flex items-center">
                    <span className="inline-block w-2 h-2 rounded-full bg-blue-500 mr-1.5"></span>
                    Clubbing mode: Adding new representative query under Token <strong className="ml-1 font-mono">{selectedTokenOption}</strong>
                  </span>
                )}
              </div>
            </div>

          </div>

          {/* Address, District & PIN Code */}
          <div>
            <label className="block text-govBlue text-xs font-bold uppercase tracking-wider mb-2">
              Address, District & PIN Code <span className="text-red-500">*</span>
            </label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Enter complete address with district and PIN code"
              rows="3"
              className="w-full py-3 px-4 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-sm font-semibold text-gray-800"
              required
            ></textarea>
          </div>

          {/* Representative Divider (with center title, user icon, and horizontal lines matching target layout) */}
          <div className="flex items-center space-x-3 py-4">
            <div className="h-[1px] flex-grow bg-gray-200"></div>
            
            <div className="flex items-center space-x-2 text-govBlue font-extrabold text-sm uppercase tracking-wider font-sans">
              {/* User Avatar Silhouette */}
              <svg className="w-5 h-5 text-govBlue" fill="currentColor" viewBox="0 0 24 24">
                <path fillRule="evenodd" d="M7.5 6a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM3.75 16.65c0-2.43 1.92-4.4 4.35-4.4h7.8c2.43 0 4.35 1.97 4.35 4.4V18a1 1 0 01-1 1H4.75a1 1 0 01-1-1v-1.35z" clipRule="evenodd" />
              </svg>
              <span>Office Representative Details</span>
            </div>
            
            <div className="h-[1px] flex-grow bg-gray-200"></div>
          </div>

          {/* Part 2: Representative details inputs */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* Representative Name */}
            <div>
              <label className="block text-govBlue text-xs font-bold uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>Representative Name <span className="text-red-500">*</span></span>
                {tokenInfo.representatives && tokenInfo.representatives.length > 0 && (
                  <span className="text-[10px] font-normal normal-case">
                    {isNewRep ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsNewRep(false);
                          if (tokenInfo.representatives[0]) {
                            const first = tokenInfo.representatives[0];
                            setSelectedRepValue(first.rep_name);
                            setRepName(first.rep_name);
                            setMobile(first.mobile || '');
                            setEmail(first.email || '');
                          }
                        }}
                        className="text-govBlue hover:underline font-bold cursor-pointer"
                      >
                        ← Choose saved ({tokenInfo.representatives.length})
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsNewRep(true);
                          setSelectedRepValue('NEW_ENTRY');
                          setRepName('');
                          setMobile('');
                          setEmail('');
                        }}
                        className="text-govBlue hover:underline font-bold cursor-pointer"
                      >
                        + New Entry
                      </button>
                    )}
                  </span>
                )}
              </label>

              {tokenInfo.representatives && tokenInfo.representatives.length > 0 && !isNewRep ? (
                <div className="relative">
                  <select
                    value={selectedRepValue}
                    onChange={handleRepresentativeSelectChange}
                    className="w-full py-3 px-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-sm font-semibold text-gray-800 bg-white"
                    required
                  >
                    <option value="">-- Select Representative --</option>
                    {tokenInfo.representatives.map((rep, idx) => (
                      <option key={idx} value={rep.rep_name}>
                        {rep.rep_name} {rep.mobile ? `(${rep.mobile})` : ''}
                      </option>
                    ))}
                    <option value="NEW_ENTRY">➕ New Entry (Enter New Representative)</option>
                  </select>
                </div>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    value={repName}
                    onChange={(e) => setRepName(e.target.value)}
                    placeholder="Enter representative name"
                    className="w-full pr-10 pl-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-sm font-semibold text-gray-800"
                    required
                  />
                  <span className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 pointer-events-none">
                    {/* User icon on right */}
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </span>
                </div>
              )}
            </div>



            {/* Mobile Number */}
            <div>
              <label className="block text-govBlue text-xs font-bold uppercase tracking-wider mb-2">
                Mobile Number <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/[^0-9]/g, ''))}
                  maxLength={10}
                  placeholder="Enter 10-digit mobile number"
                  className="w-full pr-10 pl-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-sm font-semibold text-gray-800"
                  required
                />
                <span className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 pointer-events-none">
                  {/* Telephone Handset icon on right */}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </span>
              </div>
            </div>

            {/* Official Mail Address */}
            <div>
              <label className="block text-govBlue text-xs font-bold uppercase tracking-wider mb-2">
                Official Mail Address <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter official mail address"
                  className="w-full pr-10 pl-4 py-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-sm font-semibold text-gray-800"
                  required
                />
                <span className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-gray-400 pointer-events-none">
                  {/* Mail Envelope icon on right */}
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </span>
              </div>
            </div>

          </div>

          {/* Part 2.5: Pension Case / Return Details (PNSNR_NAME & Auto-fetched Details) */}
          <div className="pt-2">
            <div className="flex items-center space-x-3 py-3">
              <div className="h-[1px] flex-grow bg-gray-200"></div>
              <div className="flex items-center space-x-2 text-govBlue font-extrabold text-sm uppercase tracking-wider font-sans">
                <svg className="w-5 h-5 text-govGold" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span>Pensioner / Case Details (Excel & Database Records)</span>
              </div>
              <div className="h-[1px] flex-grow bg-gray-200"></div>
            </div>

            <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-govBlue uppercase tracking-wider">
                    Select Pensioner (PNSNR_NAME)
                  </span>
                  <p className="text-[11px] text-gray-500">
                    Select a pensioner from the office database to auto-fetch case details, or enter a new pensioner name.
                  </p>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                  {pensionCasesList.length > 0 && (
                    <div className="flex items-center gap-1.5 text-[10px] font-bold">
                      <span className="bg-blue-100 text-govBlue px-2.5 py-1 rounded-full border border-blue-200 shadow-2xs">
                        {availableCases.length} available
                      </span>
                      {registeredCases.length > 0 && (
                        <span className="bg-amber-100 text-amber-900 px-2.5 py-1 rounded-full border border-amber-200 shadow-2xs">
                          {registeredCases.length} registered in tokens
                        </span>
                      )}
                    </div>
                  )}

                  {/* Skip Case File Action Button */}
                  {!isCaseFileSkipped ? (
                    <button
                      type="button"
                      onClick={handleSkipCaseFile}
                      className="inline-flex items-center gap-1 px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
                      title="Skip attaching a case file for this query"
                    >
                      <span>⏭️</span>
                      <span>Skip Case File</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleUnskipCaseFile}
                      className="inline-flex items-center gap-1 px-3 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold transition shadow-2xs cursor-pointer"
                    >
                      <span>↺</span>
                      <span>Attach Case File</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Database Tally Section for Complete Transparency */}
              {pensionCasesList.length > 0 && (
                <div className="bg-white border border-gray-200 rounded-lg p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-govBlue text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                      <span>📊</span>
                      <span>Database Tally for this Office</span>
                      <span className="text-gray-400 font-normal">
                        ({pensionCasesList.length} total records: {availableCases.length} available, {registeredCases.length} registered)
                      </span>
                    </span>
                    {registeredCases.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowTallyBreakdown(!showTallyBreakdown)}
                        className="text-[10px] text-blue-600 hover:text-blue-800 font-bold underline cursor-pointer"
                      >
                        {showTallyBreakdown ? 'Hide Registered Tally ▲' : 'Show Registered Tally ▼'}
                      </button>
                    )}
                  </div>

                  {/* Breakdown of already registered cases */}
                  {showTallyBreakdown && registeredCases.length > 0 && (
                    <div className="pt-2 border-t border-gray-200 space-y-1.5 animate-fade-in">
                      <div className="text-[10px] text-gray-500 font-semibold mb-1">
                        The following case(s) are already linked to generated tokens and are excluded from the available dropdown:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {registeredCases.map(c => (
                          <div key={c.id} className="p-2 bg-slate-50 border border-slate-200 rounded text-[11px] flex items-center justify-between">
                            <div>
                              <span className="font-bold text-gray-800">{c.pnsnr_name}</span>
                              <span className="block text-[10px] text-gray-500 font-mono">App: {c.app_no || 'N/A'} | Class: {c.pnsn_class || 'N/A'}</span>
                            </div>
                            <div className="text-right">
                              <span className="inline-block bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded">
                                Token: {c.registered_token_no}
                              </span>
                              {c.registered_rep_name && (
                                <span className="block text-[9px] text-gray-400">Rep: {c.registered_rep_name}</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Skipped Banner vs Active Inputs */}
              {isCaseFileSkipped ? (
                <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-sm animate-fade-in">
                  <div className="flex items-start space-x-3">
                    <span className="text-2xl shrink-0 mt-0.5">⏭️</span>
                    <div>
                      <h4 className="font-extrabold text-xs uppercase tracking-wider text-amber-900">
                        Case File Skipped (No Case File Attached)
                      </h4>
                      <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                        This token will be generated as a general office query without any attached pensioner case file. 
                        <strong>No case file details or &quot;View Case File&quot; options will be visible in BO Dashboard or AAO Dashboard.</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleUnskipCaseFile}
                    className="px-3.5 py-1.5 bg-white border border-amber-400 hover:bg-amber-100 text-amber-900 font-extrabold text-xs rounded-lg shadow-sm transition cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    ↺ Attach Case File Instead
                  </button>
                </div>
              ) : (
                <>
                  {/* Pensioner Selector Dropdown */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-gray-700 text-xs font-bold uppercase tracking-wider mb-1.5">
                        Pensioner from Database
                      </label>
                      <select
                        value={selectedCaseId}
                        onChange={(e) => handleCaseSelectChange(e.target.value)}
                        className="w-full py-2.5 px-3 rounded-lg border border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45 text-xs font-semibold text-gray-800 bg-white"
                      >
                        <option value="">-- Select Pensioner from Database ({availableCases.length} available) --</option>
                        <option value="SKIP_CASE">⏭️ Skip Case File (No Case File / General Office Query)</option>
                        {availableCases.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.pnsnr_name} (App: {c.app_no} | Class: {c.pnsn_class || 'N/A'})
                          </option>
                        ))}
                        <option value="NEW">➕ Enter New Pensioner Name / Case</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-gray-700 text-xs font-bold uppercase tracking-wider mb-1.5 flex items-center justify-between">
                        <span>Pensioner Name (PNSNR_NAME)</span>
                        {isAutoFetched && (
                          <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                            ✓ Auto-fetched
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={pnsnrName}
                        onChange={(e) => handlePnsnrNameInput(e.target.value)}
                        placeholder="Enter or verify pensioner name"
                        readOnly={isAutoFetched}
                        className={`w-full py-2.5 px-3 rounded-lg border text-xs font-semibold ${
                          isAutoFetched
                            ? 'bg-gray-100 text-gray-700 border-gray-300 cursor-not-allowed font-bold'
                            : 'bg-white text-gray-800 border-gray-300 focus:outline-none focus:ring-2 focus:ring-govBlue/45'
                        }`}
                      />
                      {isAutoFetched && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAutoFetched(false);
                            setIsNewPensioner(true);
                            setSelectedCaseId('NEW');
                          }}
                          className="text-[10px] text-blue-600 hover:underline mt-1 font-semibold cursor-pointer"
                        >
                          Want to enter a different name? Click here
                        </button>
                      )}
                      {pnsnrSearchMatch && !isAutoFetched && (
                        <div className="mt-2 p-2 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between text-xs text-amber-900">
                          <span>
                            Found in database: <strong>{pnsnrSearchMatch.pnsnr_name}</strong> (App: {pnsnrSearchMatch.app_no})
                          </span>
                          <button
                            type="button"
                            onClick={() => applyMatchedCase(pnsnrSearchMatch)}
                            className="ml-2 px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold cursor-pointer"
                          >
                            Auto-fill Details
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Read-Only Auto-fetched Case Details (when a case is selected from DB) */}
                  {isAutoFetched && (
                    <div className="bg-white border-2 border-emerald-200 rounded-xl p-4 shadow-sm space-y-3">
                      <div className="flex items-center justify-between border-b border-gray-200 pb-2">
                        <span className="text-xs font-extrabold text-emerald-800 uppercase tracking-wider flex items-center">
                          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-2"></span>
                          Pension Case Record — Auto-fetched from Database (Non-Editable)
                        </span>
                        <span className="text-[10px] font-mono font-bold bg-slate-100 text-govBlue px-2 py-0.5 rounded border border-slate-200">
                          Status: {caseStatus || 'ACTIVE'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Department</span>
                          <span className="font-semibold text-gray-800">{deptt || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Designation</span>
                          <span className="font-semibold text-gray-800">{pnsnrDesignation || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Section & Charge</span>
                          <span className="font-semibold text-govBlue font-mono">Sec: {secn || '-'} / Chg: {chg || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Application No</span>
                          <span className="font-mono font-bold text-gray-900">{appNo || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">File ID</span>
                          <span className="font-mono text-gray-700">{fileId || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Return Date</span>
                          <span className="font-mono text-gray-700">{returnDate || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Pension Class</span>
                          <span className="font-semibold text-gray-800">{pnsnClass || '-'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Case Status</span>
                          <span className="font-bold text-amber-700">{caseStatus || '-'}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* If entering a new pensioner manually */}
                  {isNewPensioner && !isAutoFetched && (
                    <div className="bg-white border border-blue-200 rounded-xl p-4 shadow-sm space-y-3">
                      <div className="flex items-center justify-between border-b border-gray-200 pb-2">
                        <span className="text-xs font-bold text-govBlue uppercase tracking-wider flex items-center">
                          <span className="inline-block w-2 h-2 rounded-full bg-blue-500 mr-2"></span>
                          New Pensioner Entry (Details will be saved into Database)
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider block mb-1">Department</label>
                          <input
                            type="text"
                            value={deptt}
                            onChange={(e) => setDeptt(e.target.value)}
                            placeholder="e.g. SCHOOL EDUCATION"
                            className="w-full py-1.5 px-2 rounded border border-gray-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider block mb-1">Designation</label>
                          <input
                            type="text"
                            value={pnsnrDesignation}
                            onChange={(e) => setPnsnrDesignation(e.target.value)}
                            placeholder="e.g. AT"
                            className="w-full py-1.5 px-2 rounded border border-gray-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider block mb-1">App No</label>
                          <input
                            type="text"
                            value={appNo}
                            onChange={(e) => setAppNo(e.target.value)}
                            placeholder="Application Number"
                            className="w-full py-1.5 px-2 rounded border border-gray-300 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-gray-500 font-bold uppercase tracking-wider block mb-1">Pension Class</label>
                          <input
                            type="text"
                            value={pnsnClass}
                            onChange={(e) => setPnsnClass(e.target.value)}
                            placeholder="e.g. RETIRING PENSION"
                            className="w-full py-1.5 px-2 rounded border border-gray-300 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Part 3: Services Required (colored borders: Blue, Green, Purple) */}
          <div className="space-y-4 pt-4">
            
            <div className="flex items-center space-x-3 mb-2">
              <span className="text-govBlue font-bold text-xs uppercase tracking-wider">Services Required</span>
              <span className="text-gray-400 text-xs font-semibold tracking-wide">(Select all that apply)</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              
              {/* PENSION (Blue Border Card) */}
              <label
                className={`border-2 rounded-xl p-5 flex items-center justify-start space-x-4 cursor-pointer select-none transition-all duration-200 ${
                  services.PENSION
                    ? 'border-blue-500 bg-blue-50/20 shadow-sm font-bold'
                    : 'border-blue-500/30 hover:border-blue-500 hover:bg-slate-50/50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={services.PENSION}
                  onChange={() => handleServiceChange('PENSION')}
                  className="h-5 w-5 text-blue-600 border-blue-400 rounded focus:ring-blue-500 cursor-pointer"
                />
                <span className="font-extrabold text-xs tracking-widest text-blue-900 uppercase">PENSION</span>
              </label>

              {/* ACCOUNTS (Green Border Card) */}
              <label
                className={`border-2 rounded-xl p-5 flex items-center justify-start space-x-4 cursor-pointer select-none transition-all duration-200 ${
                  services.ACCOUNTS
                    ? 'border-emerald-500 bg-emerald-50/20 shadow-sm font-bold'
                    : 'border-emerald-500/30 hover:border-emerald-500 hover:bg-slate-50/50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={services.ACCOUNTS}
                  onChange={() => handleServiceChange('ACCOUNTS')}
                  className="h-5 w-5 text-emerald-600 border-emerald-400 rounded focus:ring-emerald-500 cursor-pointer"
                />
                <span className="font-extrabold text-xs tracking-widest text-emerald-900 uppercase">ACCOUNTS</span>
              </label>

              {/* GPF (Purple Border Card) */}
              <label
                className={`border-2 rounded-xl p-5 flex items-center justify-start space-x-4 cursor-pointer select-none transition-all duration-200 ${
                  services.GPF
                    ? 'border-purple-500 bg-purple-50/20 shadow-sm font-bold'
                    : 'border-purple-500/30 hover:border-purple-500 hover:bg-slate-50/50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={services.GPF}
                  onChange={() => handleServiceChange('GPF')}
                  className="h-5 w-5 text-purple-600 border-purple-400 rounded focus:ring-purple-500 cursor-pointer"
                />
                <span className="font-extrabold text-xs tracking-widest text-purple-900 uppercase">GPF</span>
              </label>

            </div>
          </div>

          {/* Clubbing Mode Notification Banner */}
          {selectedTokenOption !== 'NEW' && (
            <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-300 rounded-xl flex items-start space-x-3 text-xs text-blue-900 shadow-sm">
              <span className="text-xl flex-shrink-0 mt-0.5">🔗</span>
              <div>
                <span className="font-extrabold text-govBlue uppercase tracking-wider block mb-1">
                  Token Clubbing Active (Token #{selectedTokenOption})
                </span>
                <p className="leading-relaxed">
                  Submitting this form will <strong>add a new query for {repName ? `"${repName}"` : 'this representative'}</strong> clubbed under token{' '}
                  <span className="font-mono font-extrabold text-govBlue bg-white px-2 py-0.5 rounded border border-blue-300">
                    {selectedTokenOption}
                  </span>
                  . Existing representative queries under this token will NOT be overwritten, and all queries will appear clubbed together in the AAO dashboard.
                </p>
              </div>
            </div>
          )}

          {/* Centered Submit Button with Airplane Icon */}
          <div className="pt-2 border-t border-gray-100 flex justify-center">
            <button
              type="submit"
              disabled={loading}
              className="bg-govBlue hover:bg-govBlue-dark text-white font-bold py-3.5 px-8 rounded-lg tracking-wider uppercase text-sm shadow transition duration-200 flex items-center justify-center space-x-2 cursor-pointer"
            >
              {loading ? (
                <span className="animate-spin h-5 w-5 border-2 border-white border-t-transparent rounded-full"></span>
              ) : (
                <>
                  {/* Paper airplane send icon */}
                  <svg className="w-4 h-4 fill-current transform rotate-45 -mt-0.5" viewBox="0 0 24 24">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                  </svg>
                  <span>
                    {selectedTokenOption !== 'NEW'
                      ? `SUBMIT & CLUB UNDER TOKEN ${selectedTokenOption}`
                      : 'SUBMIT REGISTRATION'}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Part 4: Previously Raised Entries / Queries for this Office */}
          {existingTokens.length > 0 && (
            <div className="mt-8 pt-6 border-t border-gray-200 text-left">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
                <div>
                  <h4 className="text-govBlue font-extrabold text-xs uppercase tracking-wider flex items-center">
                    <svg className="w-5 h-5 mr-2 text-govGold" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    All Registered Entries for this Office ({existingTokens.length} total)
                  </h4>
                  <span className="text-[11px] text-gray-500 font-medium">
                    Sorted in descending order. Click on any token to club a new entry under it.
                  </span>
                </div>

                {/* Table Filter & Sort Controls */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <input
                      type="text"
                      value={tableSearchTerm}
                      onChange={(e) => setTableSearchTerm(e.target.value)}
                      placeholder="Search entries..."
                      className="pl-7 pr-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 focus:outline-none focus:ring-1 focus:ring-govBlue w-36 sm:w-44 bg-white"
                    />
                    <svg className="w-3.5 h-3.5 text-gray-400 absolute left-2 top-2" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>

                  <div className="flex items-center space-x-1.5 bg-slate-50 border border-gray-300 rounded-lg px-2.5 py-1">
                    <label className="text-[10px] text-gray-500 font-extrabold uppercase">Sort:</label>
                    <select
                      value={tableSortOrder}
                      onChange={(e) => setTableSortOrder(e.target.value)}
                      className="text-xs font-bold text-govBlue bg-transparent focus:outline-none cursor-pointer"
                    >
                      <option value="token_desc">Token No (Descending ↓)</option>
                      <option value="token_asc">Token No (Ascending ↑)</option>
                      <option value="date_desc">Newest First (Date / ID ↓)</option>
                      <option value="date_asc">Oldest First (Date / ID ↑)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-sm">
                <table className="w-full text-left border-collapse text-xs md:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-gray-200 text-govBlue font-extrabold uppercase tracking-wider text-[10px]">
                      <th
                        className="py-3 px-4 cursor-pointer select-none hover:bg-slate-100 transition"
                        onClick={() => setTableSortOrder(prev => prev === 'token_desc' ? 'token_asc' : 'token_desc')}
                        title="Click to toggle Descending / Ascending sort"
                      >
                        <div className="flex items-center space-x-1.5">
                          <span>Token No</span>
                          {tableSortOrder === 'token_desc' && <span className="text-amber-600 font-black text-xs">▼ (Desc)</span>}
                          {tableSortOrder === 'token_asc' && <span className="text-blue-600 font-black text-xs">▲ (Asc)</span>}
                          {!tableSortOrder.startsWith('token') && <span className="text-gray-400 text-xs">⇅</span>}
                        </div>
                      </th>
                      <th className="py-3 px-4">Representative Name</th>
                      <th className="py-3 px-4">Mobile</th>
                      <th className="py-3 px-4 text-center">Pension</th>
                      <th className="py-3 px-4 text-center">Accounts</th>
                      <th className="py-3 px-4 text-center">GPF</th>
                      <th className="py-3 px-4 text-center">Overall Status</th>
                      <th className="py-3 px-4 text-center">Clubbing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedAndFilteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan="8" className="py-8 text-center text-gray-500 font-medium italic text-xs">
                          No matching registered entries found for this search filter.
                        </td>
                      </tr>
                    ) : (
                      sortedAndFilteredEntries.map((tk, idx) => {
                        const isSameToken = sortedAndFilteredEntries.filter(x => x.token_number === tk.token_number).length > 1;
                        const isCurrentlySelected = selectedTokenOption === tk.token_number;
                        return (
                          <tr key={tk.entry_id || idx} className={`border-b border-gray-200 hover:bg-slate-50/70 transition duration-150 ${isCurrentlySelected ? 'bg-blue-50/50' : ''}`}>
                            <td className="py-3 px-4 font-mono font-extrabold text-govBlue">
                              <button
                                type="button"
                                onClick={() => {
                                  handleTokenSelectChange({ target: { value: tk.token_number } });
                                }}
                                className="hover:underline text-left cursor-pointer flex items-center space-x-1.5"
                                title="Click to club a new query under this token"
                              >
                                <span>{tk.token_number}</span>
                                {isSameToken && (
                                  <span className="text-[9px] bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-sans font-bold">
                                    Clubbed
                                  </span>
                                )}
                                {isCurrentlySelected && (
                                  <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-sans font-bold">
                                    Selected
                                  </span>
                                )}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-gray-800">
                              <div className="font-bold">{tk.rep_name || 'No Name'}</div>
                              {tk.pnsnr_name && (
                                <div className="text-[10px] text-govBlue font-semibold flex items-center gap-1 mt-0.5">
                                  <span>👤 Pensioner: {tk.pnsnr_name}</span>
                                  {tk.app_no && <span className="font-mono text-gray-500">({tk.app_no})</span>}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-gray-600">
                              {tk.mobile || '-'}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {tk.service_pension ? (
                                <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${tk.service_pension === 'Completed' || tk.service_pension === 'Resolved' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-amber-50 text-amber-700 border border-amber-100'}`}>
                                  {tk.service_pension}
                                </span>
                              ) : <span className="text-gray-400 font-bold italic text-[11px]">-</span>}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {tk.service_accounts ? (
                                <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${tk.service_accounts === 'Completed' || tk.service_accounts === 'Resolved' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-amber-50 text-amber-700 border border-amber-100'}`}>
                                  {tk.service_accounts}
                                </span>
                              ) : <span className="text-gray-400 font-bold italic text-[11px]">-</span>}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {tk.service_gpf ? (
                                <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${tk.service_gpf === 'Completed' || tk.service_gpf === 'Resolved' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-amber-50 text-amber-700 border border-amber-100'}`}>
                                  {tk.service_gpf}
                                </span>
                              ) : <span className="text-gray-400 font-bold italic text-[11px]">-</span>}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${tk.status === 'Completed' || tk.status === 'Resolved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                                {tk.status || 'Pending'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  handleTokenSelectChange({ target: { value: tk.token_number } });
                                }}
                                className="px-2.5 py-1 bg-govBlue/10 hover:bg-govBlue hover:text-white text-govBlue font-bold rounded text-[10px] transition cursor-pointer"
                              >
                                + Club Here
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </form>
      </div>
    </div>
  );
}
