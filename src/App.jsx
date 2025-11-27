import React, { useState, useEffect } from 'react';
import { Copy, Share2, Plus, FileText, Search, CheckCircle, RefreshCw, AlertTriangle, Save, Trash2, Edit2, ExternalLink, PenTool, Link as LinkIcon, DownloadCloud, ArrowLeft } from 'lucide-react';

const KEYWORDS = ["중부해경청", "서특단", "인천해경", "평택해경", "태안해경", "보령해경"];

export default function NewsScrapApp() {
  const [selectedKeyword, setSelectedKeyword] = useState(KEYWORDS[0]);
  
  const [scrappedItems, setScrappedItems] = useState([]); 
  const [reportContent, setReportContent] = useState("");
  
  const [activeTab, setActiveTab] = useState("news"); 
  const [toastMessage, setToastMessage] = useState("");
  const [newsList, setNewsList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false); 
  const [errorMsg, setErrorMsg] = useState("");
  
  const [currentEngine, setCurrentEngine] = useState("google");

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualInput, setManualInput] = useState({ title: "", link: "", source: "", summary: "" });

  useEffect(() => {
    const savedItems = localStorage.getItem("scrappedItems");
    if (savedItems) {
      setScrappedItems(JSON.parse(savedItems));
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("scrappedItems", JSON.stringify(scrappedItems));
    generateReport();
  }, [scrappedItems]);

  const generateReport = () => {
    const today = new Date();
    const month = today.getMonth() + 1;
    const date = today.getDate();
    const day = ['일', '월', '화', '수', '목', '금', '토'][today.getDay()];
    
    const localNews = scrappedItems.filter(item => item.type === 'local');
    const refNews = scrappedItems.filter(item => item.type === 'ref');

    let text = `[${month}.${date}.(${day}) 중부청 관내 언론 스크랩]\n`;
    text += `❏ 관내보도 ${localNews.length}건, 참고보도 ${refNews.length}건 입니다.\n\n`;

    text += `❏ 관내보도\n`;
    if (localNews.length === 0) {
      text += `(보도 없음)\n`;
    } else {
      localNews.forEach(news => {
        text += `[${news.source}] ${news.title}\n${news.link}\n➥(요약) ${news.summary}\n\n`;
      });
    }

    text += `❏ 참고보도\n`;
    if (refNews.length === 0) {
      text += `참고보도 없습니다.\n`; 
    } else {
      refNews.forEach(news => {
        text += `[${news.source}] ${news.title}\n${news.link}\n➥(요약) ${news.summary}\n\n`;
      });
    }

    setReportContent(text);
  };

  const formatDate = (dateString) => {
    try {
      const date = new Date(dateString);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    } catch (e) { return ""; }
  };

  const cleanSummary = (html) => {
    if (!html) return "요약 내용이 없습니다.";
    const temp = document.createElement("div");
    temp.innerHTML = html;
    const text = temp.textContent || temp.innerText || "";
    return text.length > 120 ? text.substring(0, 120) + "..." : text;
  };

  const analyzeLink = async () => {
    if (!manualInput.link) {
      showToast("링크를 먼저 입력해줘!");
      return;
    }
    
    if (!manualInput.link.startsWith('http')) {
        showToast("http:// 또는 https:// 로 시작하는 주소를 넣어줘.");
        return;
    }

    setAnalyzing(true);
    let htmlContent = null;

    try {
      try {
        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(manualInput.link)}`;
        const response = await fetch(proxyUrl);
        if (response.ok) {
          const data = await response.json();
          if (data.contents) htmlContent = data.contents;
        }
      } catch (e) {
        console.warn("AllOrigins failed, trying fallback...", e);
      }

      if (!htmlContent) {
        try {
           const fallbackUrl = `https://corsproxy.io/?${encodeURIComponent(manualInput.link)}`;
           const response = await fetch(fallbackUrl);
           if (response.ok) {
             htmlContent = await response.text();
           }
        } catch (e) {
           console.warn("Fallback proxy failed", e);
        }
      }

      if (!htmlContent) throw new Error("내용을 가져올 수 없어.");

      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlContent, "text/html");

      const ogTitle = doc.querySelector('meta[property="og:title"]')?.content || doc.title || "";
      const ogDesc = doc.querySelector('meta[property="og:description"]')?.content || "";
      const ogSite = doc.querySelector('meta[property="og:site_name"]')?.content;

      let source = ogSite;
      if (!source) {
        try {
            const hostname = new URL(manualInput.link).hostname;
            source = hostname.replace('www.', '').split('.')[0].toUpperCase();
        } catch(e) { source = "뉴스"; }
      }

      setManualInput(prev => ({
        ...prev,
        title: ogTitle || "제목을 찾을 수 없음",
        summary: ogDesc.length > 100 ? ogDesc.substring(0, 100) + "..." : (ogDesc || "요약 내용을 찾을 수 없습니다."),
        source: source
      }));
      
      showToast("정보를 불러왔어! 내용 확인해봐.");

    } catch (error) {
      console.error(error);
      showToast("자동 분석에 실패했어 ㅠㅠ 직접 입력해줘.");
    } finally {
      setAnalyzing(false);
    }
  };

  const fetchGoogleNews = async () => {
    setLoading(true);
    setErrorMsg("");
    setNewsList([]); 
    
    try {
      const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(selectedKeyword)}&hl=ko&gl=KR&ceid=KR:ko`;
      const apiUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`;
      
      const response = await fetch(apiUrl);
      const data = await response.json();

      if (data.status !== 'ok') throw new Error("뉴스 데이터 수신 실패");

      const items = data.items.map((item, index) => {
        let source = "뉴스";
        let cleanTitle = item.title;
        let link = item.link;

        const lastDashIndex = item.title.lastIndexOf(" - ");
        if (lastDashIndex !== -1) {
            source = item.title.substring(lastDashIndex + 3).trim();
            cleanTitle = item.title.substring(0, lastDashIndex);
        } else if (item.author) {
            source = item.author;
        }

        return {
          id: `google_${index}_${Date.now()}`,
          keyword: selectedKeyword,
          source: source,
          date: formatDate(item.pubDate),
          pubDateObj: new Date(item.pubDate),
          title: cleanTitle,
          link: link, 
          summary: cleanSummary(item.description)
        };
      });

      items.sort((a, b) => b.pubDateObj - a.pubDateObj);

      if (items.length === 0) {
        setErrorMsg("검색된 뉴스가 없습니다.");
      } else {
        setNewsList(items);
      }

    } catch (error) {
      console.error(error);
      setErrorMsg("뉴스를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLinkClick = () => {
    setManualInput({
        title: "",
        link: "",
        source: "",
        summary: ""
    });
    setShowManualForm(true);
  };

  const handleEngineChange = (engine) => {
    setCurrentEngine(engine);
    if (engine === 'google') {
      fetchGoogleNews();
      setShowManualForm(false); 
    } else {
      let searchUrl = "";
      if (engine === 'naver') {
        searchUrl = `https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(selectedKeyword)}&sort=1`;
      } else if (engine === 'daum') {
        searchUrl = `https://search.daum.net/search?w=news&q=${encodeURIComponent(selectedKeyword)}&sort=recency`;
      }
      
      window.open(searchUrl, '_blank');
      setManualInput({ 
          title: "", 
          link: "", 
          source: engine === 'naver' ? '네이버뉴스' : '다음뉴스', 
          summary: "" 
      });
      setShowManualForm(true); 
    }
  };

  const addToScrap = (news, type) => {
    if (scrappedItems.some(item => item.title === news.title)) {
      showToast("이미 추가된 뉴스야!");
      return;
    }
    const newItem = { ...news, type };
    setScrappedItems(prev => [...prev, newItem]);
    showToast(type === 'local' ? "관내보도에 추가했어" : "참고보도에 추가했어");
    
    if (currentEngine === 'google') {
        setShowManualForm(false);
    } else {
        setManualInput({ title: "", link: "", source: "", summary: "" });
    }
  };

  const removeItem = (index) => {
    setScrappedItems(prev => prev.filter((_, i) => i !== index));
  };

  const updateItem = (index, field, value) => {
    const updated = [...scrappedItems];
    updated[index][field] = value;
    setScrappedItems(updated);
  };

  const resetAll = () => {
    if (window.confirm("작성 중인 내용을 모두 지울까?")) {
      setScrappedItems([]);
      setReportContent("");
      showToast("초기화 완료!");
    }
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 2000);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(reportContent).then(() => {
      showToast("복사 완료!");
    });
  };

  const saveTemp = () => {
    localStorage.setItem("scrappedItems", JSON.stringify(scrappedItems));
    showToast("임시저장 완료!");
  };

  const shareReport = () => {
    if (navigator.share) {
      navigator.share({
        title: '언론 스크랩',
        text: reportContent,
      }).catch(console.error);
    } else {
      copyToClipboard();
    }
  };

  const handleManualSubmit = (type) => {
    if (!manualInput.title) {
        showToast("제목은 필수야!");
        return;
    }
    const newItem = {
        id: `manual_${Date.now()}`,
        keyword: selectedKeyword,
        source: manualInput.source || "뉴스",
        date: formatDate(new Date()),
        title: manualInput.title,
        link: manualInput.link || "#",
        summary: manualInput.summary || "요약 없음"
    };
    addToScrap(newItem, type);
  };

  useEffect(() => {
    if (currentEngine === 'google') {
      fetchGoogleNews();
    }
  }, [selectedKeyword]);

  const isManualMode = currentEngine !== 'google' || showManualForm;

  return (
    <div className="flex flex-col h-screen bg-gray-50 max-w-md mx-auto shadow-xl overflow-hidden font-sans text-gray-900">
      
      {/* Header */}
      <header className="bg-blue-900 text-white p-4 flex justify-between items-center shrink-0">
        <div>
          <h1 className="text-lg font-bold">해경 언론스크랩</h1>
          <p className="text-xs text-blue-200">
            {scrappedItems.length}건 작성 중
          </p>
        </div>
        <button onClick={resetAll} className="text-xs bg-blue-800 px-3 py-1.5 rounded hover:bg-red-600 transition-colors flex items-center">
          <Trash2 size={12} className="mr-1"/> 초기화
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-hidden flex flex-col">
        {activeTab === 'news' ? (
          <div className="flex flex-col h-full">
            {/* Keywords */}
            <div className="overflow-x-auto whitespace-nowrap p-2 bg-white border-b border-gray-200 scrollbar-hide">
              <div className="flex space-x-2">
                {KEYWORDS.map(k => (
                  <button
                    key={k}
                    onClick={() => setSelectedKeyword(k)}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                      selectedKeyword === k 
                        ? 'bg-blue-600 text-white shadow-md' 
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            {/* Search Engine Tabs */}
            <div className="flex p-2 bg-gray-50 border-b border-gray-200 space-x-1">
                <button 
                    onClick={() => handleEngineChange('google')}
                    className={`flex-1 py-2 text-xs font-bold rounded flex justify-center items-center ${currentEngine === 'google' ? 'bg-blue-600 text-white shadow' : 'bg-white text-gray-600 border'}`}
                >
                    Google (앱보기)
                </button>
                <button 
                    onClick={() => handleEngineChange('daum')}
                    className={`flex-1 py-2 text-xs font-bold rounded flex justify-center items-center ${currentEngine === 'daum' ? 'bg-blue-400 text-white shadow' : 'bg-white text-blue-500 border'}`}
                >
                    다음 (새창)
                </button>
                <button 
                    onClick={() => handleEngineChange('naver')}
                    className={`flex-1 py-2 text-xs font-bold rounded flex justify-center items-center ${currentEngine === 'naver' ? 'bg-green-500 text-white shadow' : 'bg-white text-green-600 border'}`}
                >
                    네이버 (새창)
                </button>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-gray-50">
              
              {/* --- 구글 리스트 모드 --- */}
              {!isManualMode && (
                <>
                  <div className="flex justify-between items-center px-1 mb-1">
                     <div className="text-xs text-gray-500 flex items-center">
                        <Search size={12} className="mr-1"/> '{selectedKeyword}' 검색 결과
                     </div>
                     <button onClick={() => fetchGoogleNews()} className="text-xs text-blue-600 flex items-center bg-blue-50 px-2 py-1 rounded hover:bg-blue-100">
                        <RefreshCw size={10} className={`mr-1 ${loading ? 'animate-spin' : ''}`}/> 새로고침
                     </button>
                  </div>

                  {loading ? (
                    <div className="flex flex-col justify-center items-center py-20 space-y-4">
                       <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-900"></div>
                       <p className="text-xs text-gray-400">Google 뉴스 가져오는 중...</p>
                    </div>
                  ) : errorMsg ? (
                    <div className="text-center text-gray-500 py-10 text-xs">
                        {errorMsg}
                    </div>
                  ) : (
                    newsList.map((news, idx) => (
                        <div key={news.id || idx} className="bg-white p-4 rounded-lg shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                          <div className="flex justify-between items-start mb-2">
                            <div className="flex items-center space-x-2">
                              <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                                {news.source}
                              </span>
                              <span className="text-[10px] text-gray-400">
                                {news.date}
                              </span>
                            </div>
                          </div>
                          {/* 제목 클릭 시 새 창 열림 + 입력폼 전환 (빈칸) */}
                          <h3 className="font-bold text-md mb-2 leading-tight">
                             <a 
                               href={news.link} 
                               target="_blank" 
                               rel="noreferrer"
                               className="hover:underline cursor-pointer"
                               onClick={() => handleGoogleLinkClick()}
                             >
                                {news.title}
                             </a>
                          </h3>
                          <p className="text-sm text-gray-600 line-clamp-2 mb-2 bg-gray-50 p-2 rounded text-xs">
                            {news.summary}
                          </p>
                          
                          <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
                             {/* 링크 클릭 시 새 창 열림 + 입력폼 전환 (빈칸) */}
                             <a 
                               href={news.link} 
                               target="_blank" 
                               rel="noreferrer" 
                               className="text-xs text-gray-400 hover:underline truncate flex-1 mr-2 font-mono cursor-pointer"
                               onClick={() => handleGoogleLinkClick()}
                             >
                                {news.link}
                             </a>
                             <div className="flex space-x-2 shrink-0">
                                <button 
                                  onClick={() => addToScrap(news, 'ref')}
                                  className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded hover:bg-gray-200"
                                >
                                  + 참고
                                </button>
                                <button 
                                  onClick={() => addToScrap(news, 'local')}
                                  className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded font-bold hover:bg-blue-200"
                                >
                                  + 관내
                                </button>
                             </div>
                          </div>
                        </div>
                      ))
                  )}
                </>
              )}

              {/* --- 직접 입력 폼 --- */}
              {isManualMode && (
                <div className="animate-fade-in-down">
                    
                    {currentEngine === 'google' && (
                        <button 
                            onClick={() => setShowManualForm(false)}
                            className="flex items-center text-blue-600 text-xs font-bold mb-2 hover:underline"
                        >
                            <ArrowLeft size={12} className="mr-1"/> 목록으로 돌아가기
                        </button>
                    )}

                    <div className="bg-blue-50 p-4 rounded border border-blue-200 mb-4 text-center">
                        <p className="text-sm font-bold text-blue-800 mb-1">
                            {currentEngine === 'google' 
                                ? "뉴스 상세 입력 (붙여넣기)" 
                                : `'${currentEngine === 'naver' ? '네이버' : '다음'}' 검색창이 열렸어!`}
                        </p>
                        <p className="text-xs text-blue-600 mb-3">
                            {currentEngine === 'google' 
                                ? "새 창에서 복사한 링크를 아래에 붙여넣고 [가져오기]를 눌러!"
                                : "새 창에서 기사를 찾은 뒤, 링크만 복사해서 아래 붙여넣어."}
                        </p>
                        {currentEngine !== 'google' && (
                            <button 
                                onClick={() => window.open(currentEngine === 'naver' 
                                    ? `https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(selectedKeyword)}&sort=1`
                                    : `https://search.daum.net/search?w=news&q=${encodeURIComponent(selectedKeyword)}&sort=recency`, 
                                    '_blank')}
                                className="px-4 py-2 bg-blue-600 text-white text-xs rounded font-bold hover:bg-blue-700 shadow-sm"
                            >
                                <ExternalLink size={14} className="inline mr-1 mb-0.5"/>
                                {currentEngine === 'naver' ? '네이버' : '다음'} 검색창 다시 열기
                            </button>
                        )}
                    </div>

                    <div className="bg-white p-4 rounded border border-gray-300 shadow-sm">
                        <h4 className="text-sm font-bold mb-3 flex items-center text-gray-700">
                            <PenTool size={14} className="mr-2"/> 뉴스 상세 입력
                        </h4>
                        <div className="space-y-3">
                            {/* 링크 입력 및 분석 버튼 */}
                            <div>
                                <label className="block text-xs text-gray-500 mb-1">기사 링크 (URL)</label>
                                <div className="flex gap-2">
                                    <input 
                                        className="flex-1 p-2 border rounded text-xs focus:border-blue-500 outline-none font-mono" 
                                        placeholder="https://..."
                                        value={manualInput.link}
                                        onChange={(e) => setManualInput({...manualInput, link: e.target.value})}
                                    />
                                    <button
                                        onClick={analyzeLink}
                                        disabled={analyzing}
                                        className="bg-purple-600 text-white px-3 py-2 rounded text-xs font-bold hover:bg-purple-700 flex items-center"
                                    >
                                        {analyzing ? (
                                            <RefreshCw size={14} className="animate-spin"/>
                                        ) : (
                                            <>
                                                <DownloadCloud size={14} className="mr-1"/> 가져오기
                                            </>
                                        )}
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs text-gray-500 mb-1">기사 제목</label>
                                <input 
                                    className="w-full p-2 border rounded text-xs focus:border-blue-500 outline-none" 
                                    placeholder="자동으로 채워짐"
                                    value={manualInput.title}
                                    onChange={(e) => setManualInput({...manualInput, title: e.target.value})}
                                />
                            </div>
                            
                            <div>
                                <label className="block text-xs text-gray-500 mb-1">언론사</label>
                                <input 
                                    className="w-full p-2 border rounded text-xs focus:border-blue-500 outline-none" 
                                    placeholder="자동으로 채워짐"
                                    value={manualInput.source}
                                    onChange={(e) => setManualInput({...manualInput, source: e.target.value})}
                                />
                            </div>

                            <div>
                                <label className="block text-xs text-gray-500 mb-1">요약 (2~3줄)</label>
                                <textarea 
                                    className="w-full p-2 border rounded text-xs focus:border-blue-500 outline-none" 
                                    placeholder="자동으로 채워짐"
                                    rows={3}
                                    value={manualInput.summary}
                                    onChange={(e) => setManualInput({...manualInput, summary: e.target.value})}
                                />
                            </div>

                            <div className="flex gap-2 mt-2">
                                <button 
                                    onClick={() => handleManualSubmit('ref')}
                                    className="flex-1 py-2 bg-gray-100 text-gray-700 rounded text-xs hover:bg-gray-200"
                                >
                                    + 참고보도 추가
                                </button>
                                <button 
                                    onClick={() => handleManualSubmit('local')}
                                    className="flex-1 py-2 bg-blue-600 text-white rounded text-xs font-bold hover:bg-blue-700"
                                >
                                    + 관내보도 추가
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
              )}

            </div>
          </div>
        ) : (
          <div className="flex flex-col h-full bg-white">
            {/* Toolbar */}
            <div className="p-2 bg-gray-100 border-b flex justify-between items-center text-sm">
               <span className="font-bold text-gray-700 ml-2">스크랩 관리</span>
               <div className="flex space-x-2">
                  <button onClick={saveTemp} className="flex items-center px-3 py-1.5 bg-white border border-gray-300 rounded text-xs hover:bg-gray-50 text-gray-700">
                    <Save size={14} className="mr-1"/> 저장
                  </button>
                  <button onClick={shareReport} className="flex items-center px-3 py-1.5 bg-white border border-gray-300 rounded text-xs hover:bg-gray-50 text-gray-700">
                    <Share2 size={14} className="mr-1"/> 공유
                  </button>
                  <button onClick={copyToClipboard} className="flex items-center px-3 py-1.5 bg-blue-600 text-white rounded text-xs hover:bg-blue-700 font-bold">
                    <Copy size={14} className="mr-1"/> 복사
                  </button>
               </div>
            </div>

            {/* Content Area */}
            <div className="flex-1 overflow-y-auto p-4 bg-gray-50">
              
              {/* 1. 텍스트 미리보기 */}
              <div className="bg-white p-4 rounded shadow-sm border border-gray-200 mb-6">
                <h4 className="text-xs font-bold text-gray-500 mb-2">📋 생성된 보고서 미리보기</h4>
                <textarea
                    className="w-full h-[200px] text-sm leading-relaxed resize-none focus:outline-none font-mono text-gray-800 bg-gray-50 p-2 rounded"
                    value={reportContent}
                    readOnly
                />
              </div>

              {/* 2. 항목별 편집 */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 mb-2 flex items-center">
                  <Edit2 size={12} className="mr-1"/> 항목별 상세 편집
                </h4>
                <div className="space-y-3">
                  {scrappedItems.map((item, idx) => (
                    <div key={idx} className="bg-white p-3 rounded border border-gray-200 text-xs shadow-sm">
                      <div className="flex justify-between items-center mb-2 pb-2 border-b border-gray-100">
                        <div className="flex items-center gap-2">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${item.type === 'local' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>
                            {item.type === 'local' ? '관내' : '참고'}
                            </span>
                            {/* 관내/참고 전환 버튼 */}
                            <button 
                                onClick={() => updateItem(idx, 'type', item.type === 'local' ? 'ref' : 'local')}
                                className="text-[10px] text-gray-400 underline hover:text-blue-500"
                            >
                                (변경)
                            </button>
                        </div>
                        <button onClick={() => removeItem(idx)} className="text-red-500 hover:underline">삭제</button>
                      </div>
                      
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                            <span className="w-10 text-gray-400">언론사</span>
                            <input 
                                type="text" 
                                value={item.source}
                                onChange={(e) => updateItem(idx, 'source', e.target.value)}
                                className="flex-1 p-1 border rounded bg-gray-50 focus:bg-white focus:border-blue-500 outline-none"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-10 text-gray-400">제목</span>
                            <input 
                                type="text" 
                                value={item.title}
                                onChange={(e) => updateItem(idx, 'title', e.target.value)}
                                className="flex-1 p-1 border rounded bg-gray-50 focus:bg-white focus:border-blue-500 outline-none"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-10 text-gray-400">링크</span>
                            <input 
                                type="text" 
                                value={item.link}
                                onChange={(e) => updateItem(idx, 'link', e.target.value)}
                                className="flex-1 p-1 border rounded bg-gray-50 focus:bg-white focus:border-blue-500 outline-none font-mono text-[10px]"
                            />
                        </div>
                      </div>
                    </div>
                  ))}
                  {scrappedItems.length === 0 && (
                    <p className="text-center text-gray-400 py-4">추가된 뉴스가 없어.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Navigation */}
      <nav className="bg-white border-t border-gray-200 flex justify-around items-center p-2 pb-safe shrink-0">
        <button 
          onClick={() => setActiveTab('news')}
          className={`flex flex-col items-center p-2 w-full ${activeTab === 'news' ? 'text-blue-600' : 'text-gray-400'}`}
        >
          <Search size={24} />
          <span className="text-xs mt-1 font-medium">뉴스 선택</span>
        </button>
        <button 
          onClick={() => setActiveTab('report')}
          className={`flex flex-col items-center p-2 w-full ${activeTab === 'report' ? 'text-blue-600' : 'text-gray-400'}`}
        >
          <div className="relative">
            <FileText size={24} />
            {scrappedItems.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] w-4 h-4 flex items-center justify-center rounded-full">
                {scrappedItems.length}
              </span>
            )}
          </div>
          <span className="text-xs mt-1 font-medium">스크랩 작성</span>
        </button>
      </nav>

      {/* Toast */}
      {toastMessage && (
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-black/80 text-white px-4 py-2 rounded-lg text-sm shadow-xl flex items-center animate-fade-in-up z-50">
          <CheckCircle size={16} className="mr-2 text-green-400" />
          {toastMessage}
        </div>
      )}
      
      <style>{`
        .pb-safe { padding-bottom: env(safe-area-inset-bottom); }
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
        .animate-fade-in-down { animation: fadeInDown 0.3s ease-out; }
        @keyframes fadeInDown {
          from { opacity: 0; transform: translateY(-10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}