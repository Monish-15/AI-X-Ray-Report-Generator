
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { analyzeXRay, askFollowUp } from './services/geminiService';
import { fileToBase64 } from './utils/fileUtils';
import { UploadIcon, SearchIcon, SparklesIcon, DocumentTextIcon, ChevronDownIcon, ChevronUpIcon, DocumentArrowDownIcon } from './components/IconComponents';
import { Spinner } from './components/Spinner';

// Type definitions for window-injected libraries
declare global {
  interface Window {
    jspdf: any;
    html2canvas: any;
  }
}

interface AnalysisResult {
  technique: string;
  comparison: string;
  findings: {
    lungsAndPleura: string;
    heartAndMediastinum: string;
    bonesAndSoftTissues: string;
  };
  impression: string;
  recommendations: string;
}

interface GroundedResponse {
  text: string;
  sources: { uri: string; title: string }[];
}

const MarkdownRenderer: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  if (!text) return null;

  const processLine = (line: string, key: number | string) => {
    const parts = line.split(/(\*\*.*?\*\*)/g).filter(Boolean);
    return (
      <React.Fragment key={key}>
        {parts.map((part, i) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={i}>{part.slice(2, -2)}</strong>;
          }
          return part;
        })}
      </React.Fragment>
    );
  };

  const lines = text.split('\n').filter(line => line.trim() !== '');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const flushList = () => {
    if (listItems.length > 0 && listType) {
      const ListComponent = listType === 'ul' ? 'ul' : 'ol';
      const listClassName = listType === 'ul' 
        ? "list-disc list-inside space-y-1 pl-4" 
        : "list-decimal list-inside space-y-1 pl-4";

      elements.push(
        <ListComponent key={`list-${elements.length}`} className={listClassName}>
          {listItems.map((item, i) => (
            <li key={i}>{processLine(item, i)}</li>
          ))}
        </ListComponent>
      );
      listItems = [];
      listType = null;
    }
  };

  lines.forEach((line) => {
    const trimmedLine = line.trim();
    const isUnordered = trimmedLine.startsWith('- ') || trimmedLine.startsWith('* ');
    const isOrdered = /^\d+\.\s/.test(trimmedLine);

    const currentListType = isUnordered ? 'ul' : (isOrdered ? 'ol' : null);

    if (currentListType) {
      if (listType && listType !== currentListType) {
        flushList();
      }
      listType = currentListType;
      listItems.push(trimmedLine.substring(trimmedLine.indexOf(' ') + 1));
    } else {
      flushList();
      elements.push(<p key={`p-${elements.length}`} className="mb-2 last:mb-0">{processLine(line, `p-line-${elements.length}`)}</p>);
    }
  });
  flushList();


  return <div className={className}>{elements}</div>;
};


const App: React.FC = () => {
  const [apiKeyMissing, setApiKeyMissing] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [groundedResponse, setGroundedResponse] = useState<GroundedResponse | null>(null);
  const [followUpQuery, setFollowUpQuery] = useState<string>('');
  const [isLoadingAnalysis, setIsLoadingAnalysis] = useState<boolean>(false);
  const [isLoadingGrounded, setIsLoadingGrounded] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSourcesVisible, setIsSourcesVisible] = useState<boolean>(false);

  const reportContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!process.env.API_KEY) {
      console.error("VITE_API_KEY is not set in the .env file.");
      setApiKeyMissing(true);
    }
  }, []);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setImageFile(file);
      setImageUrl(URL.createObjectURL(file));
      setAnalysisResult(null);
      setGroundedResponse(null);
      setError(null);
    }
  };

  const handleAnalyzeClick = async () => {
    if (!imageFile) return;

    setIsLoadingAnalysis(true);
    setError(null);
    setAnalysisResult(null);
    setGroundedResponse(null);

    try {
      const { base64, mimeType } = await fileToBase64(imageFile);
      const resultText = await analyzeXRay(base64, mimeType);
      
      const parsedResult: AnalysisResult = JSON.parse(resultText);
      setAnalysisResult(parsedResult);
    } catch (err) {
      console.error(err);
      if (err instanceof Error && err.message.includes("API_KEY")) {
        setError("Configuration Error: Your Gemini API key is missing or invalid. Please check your .env file and restart the server.");
      } else {
        setError('Failed to analyze the image. The model may have returned an invalid format. Please try again.');
      }
    } finally {
      setIsLoadingAnalysis(false);
    }
  };

  const handleAskFollowUpClick = async () => {
    if (!followUpQuery.trim() || !analysisResult) return;

    setIsLoadingGrounded(true);
    setError(null);
    setGroundedResponse(null);

    try {
      const { text, sources } = await askFollowUp(followUpQuery, analysisResult);
      setGroundedResponse({ text, sources });
    } catch (err) {
      console.error(err);
      setError('Failed to get an answer. Please try again.');
    } finally {
      setIsLoadingGrounded(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!analysisResult || !imageUrl || !reportContainerRef.current) return;

    setIsDownloadingPdf(true);
    setError(null);

    try {
        const { jsPDF } = window.jspdf;
        const html2canvas = window.html2canvas;

        const reportCanvas = await html2canvas(reportContainerRef.current, { 
            scale: 2, // Higher scale for better quality
            backgroundColor: '#ffffff'
        });
        const reportImgData = reportCanvas.toDataURL('image/png');

        const doc = new jsPDF({
            orientation: 'p',
            unit: 'mm',
            format: 'a4'
        });

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 15;
        const contentWidth = pageWidth - margin * 2;

        doc.setFontSize(22).setFont('helvetica', 'bold');
        doc.text('AI X-Ray Diagnostic Report', pageWidth / 2, margin, { align: 'center' });
        
        let cursorY = margin + 8; // Reduced spacing

        const xrayImg = new Image();
        xrayImg.src = imageUrl;
        await new Promise(resolve => xrayImg.onload = resolve);
        
        const imgAspectRatio = xrayImg.width / xrayImg.height;
        let imgWidth = contentWidth;
        let imgHeight = imgWidth / imgAspectRatio;
        const maxImgHeight = pageHeight * 0.4;
        if (imgHeight > maxImgHeight) {
            imgHeight = maxImgHeight;
            imgWidth = imgHeight * imgAspectRatio;
        }

        const imgX = (pageWidth - imgWidth) / 2;
        doc.addImage(xrayImg, 'JPEG', imgX, cursorY, imgWidth, imgHeight);
        cursorY += imgHeight + 8; // Reduced spacing

        const reportImgProps = doc.getImageProperties(reportImgData);
        const reportImgHeightMm = contentWidth / (reportImgProps.width / reportImgProps.height);
        
        let reportPosition = 0;
        let currentPage = 1;
        while (reportPosition < reportImgHeightMm) {
            if (currentPage > 1) {
                doc.addPage();
                cursorY = margin;
            }
            
            let pageHeightLeft = pageHeight - cursorY - margin;
            
            const sliceHeight = Math.min(pageHeightLeft, reportImgHeightMm - reportPosition);
            
            // Calculate the source y-position in pixels
            const sourceY = reportPosition * (reportImgProps.height / reportImgHeightMm);
            
            doc.addImage(reportImgData, 'PNG', margin, cursorY, contentWidth, sliceHeight, undefined, 'FAST', 0, sourceY, reportImgProps.width, sliceHeight * (reportImgProps.height / reportImgHeightMm), 0, 0);

            reportPosition += sliceHeight;
            currentPage++;
             if (reportPosition < reportImgHeightMm) {
                cursorY = margin;
             }
        }

        doc.save('X-Ray-Diagnostic-Report.pdf');

    } catch (err) {
        console.error("Failed to generate PDF:", err);
        setError("Could not generate the PDF report. Please try again.");
    } finally {
        setIsDownloadingPdf(false);
    }
  };

  const ReportSection: React.FC<{title: string, content?: string, children?: React.ReactNode, isPrimary?: boolean}> = ({ title, content, children, isPrimary }) => (
    <div className={`pt-4 ${isPrimary ? 'bg-blue-50 p-4 rounded-lg' : ''}`}>
      <h3 className={`text-lg font-semibold ${isPrimary ? 'text-blue-800' : 'text-gray-800'} mb-2`}>{title}</h3>
      {content && <MarkdownRenderer text={content} className={`text-base ${isPrimary ? 'text-blue-900' : 'text-gray-700'}`} />}
      {children}
    </div>
  );

  if (apiKeyMissing) {
    return (
      <div className="min-h-screen bg-red-50 flex items-center justify-center p-4 font-sans">
        <div className="bg-white p-8 rounded-2xl shadow-lg max-w-2xl text-center border-2 border-red-500">
          <h1 className="text-3xl font-bold text-red-700 mb-4">Configuration Error</h1>
          <p className="text-gray-700 text-lg mb-2">
            The Gemini API key is missing.
          </p>
          <p className="text-gray-600 mb-6">
            To run this application, you need to provide your API key in an environment file.
          </p>
          <div className="bg-gray-100 p-4 rounded-md text-left font-mono text-sm space-y-2">
            <p>1. In the project's root directory, create a file named:</p>
            <code className="bg-gray-800 text-white p-2 rounded block w-full text-center">.env</code>
            <p>2. Add the following line to this file, replacing the placeholder with your actual key:</p>
            <p className="mt-2 bg-gray-800 text-green-300 p-3 rounded"><span className="text-purple-400">VITE_API_KEY</span>=<span className="text-yellow-300">"YOUR_API_KEY_HERE"</span></p>
          </div>
          <p className="text-gray-600 mt-6">
            After adding the key, please restart the development server for the changes to take effect.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 font-sans">
      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        <header className="text-center mb-8">
          <h1 className="text-4xl sm:text-5xl font-bold text-gray-900">
            AI X-Ray Report Generator
          </h1>
          <p className="mt-2 text-lg text-gray-600">
            Upload a chest X-ray to automatically generate a diagnostic report.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left Column: Image Upload and Preview */}
          <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-200 flex flex-col items-center">
            <h2 className="text-2xl font-semibold mb-4 text-gray-700 self-start">1. Upload X-Ray Image</h2>
            <label htmlFor="file-upload" className="w-full h-64 border-2 border-dashed border-gray-300 rounded-lg flex flex-col justify-center items-center cursor-pointer hover:border-blue-500 hover:bg-gray-50 transition-colors duration-200">
              {imageUrl ? (
                <img src={imageUrl} alt="Uploaded X-Ray" className="max-h-full max-w-full object-contain rounded-lg" />
              ) : (
                <div className="text-center">
                  <UploadIcon className="mx-auto h-12 w-12 text-gray-400" />
                  <p className="mt-2 text-sm text-gray-600">
                    <span className="font-semibold text-blue-600">Click to upload</span> or drag and drop
                  </p>
                  <p className="text-xs text-gray-500">PNG, JPG, WEBP</p>
                </div>
              )}
            </label>
            <input id="file-upload" name="file-upload" type="file" className="sr-only" accept="image/png, image/jpeg, image/webp" onChange={handleFileChange} />
            
            <div className="mt-6 w-full">
              <button
                onClick={handleAnalyzeClick}
                disabled={!imageFile || isLoadingAnalysis}
                className="w-full flex justify-center items-center gap-2 bg-blue-600 text-white font-bold py-3 px-4 rounded-lg shadow-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-transform transform hover:scale-105"
              >
                {isLoadingAnalysis ? <Spinner /> : <SparklesIcon className="h-5 w-5" />}
                <span>{isLoadingAnalysis ? 'Analyzing...' : 'Generate Report'}</span>
              </button>
            </div>
          </div>

          {/* Right Column: Results */}
          <div className="bg-white p-6 rounded-2xl shadow-lg border border-gray-200 space-y-6">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h2 className="text-2xl font-semibold text-gray-700">2. Diagnostic Report</h2>
              {analysisResult && (
                 <div className="flex items-center gap-2">
                   <button
                    onClick={handleDownloadPdf}
                    disabled={isDownloadingPdf}
                    className="flex items-center gap-2 text-sm bg-blue-600 text-white font-medium py-2 px-3 rounded-lg hover:bg-blue-700 transition-colors disabled:bg-gray-400 disabled:cursor-wait"
                  >
                    {isDownloadingPdf ? <Spinner size="sm" /> : <DocumentArrowDownIcon className="h-4 w-4" />}
                    <span>{isDownloadingPdf ? 'Generating...' : 'Download (.pdf)'}</span>
                  </button>
                </div>
              )}
            </div>
            {error && <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg" role="alert">{error}</div>}
            
            {!analysisResult && !isLoadingAnalysis && (
              <div className="text-center text-gray-500 py-16 border-2 border-dashed border-gray-200 rounded-lg">
                <DocumentTextIcon className="mx-auto h-12 w-12 text-gray-400" />
                <p className="mt-2">Your report will appear here after analysis.</p>
              </div>
            )}
            
            {isLoadingAnalysis && <div className="flex justify-center items-center py-20"><Spinner size="lg" /></div>}
            
            {analysisResult && (
               <div ref={reportContainerRef} className="space-y-4 animate-fade-in divide-y divide-gray-200 bg-white p-2 pb-0">
                <ReportSection title="Technique" content={analysisResult.technique} />
                <ReportSection title="Comparison" content={analysisResult.comparison} />
                <div className="pt-4">
                  <h3 className="text-xl font-bold text-gray-800 mb-2">Findings</h3>
                  <div className="pl-4 space-y-4">
                     <ReportSection title="Lungs and Pleura" content={analysisResult.findings.lungsAndPleura} />
                     <ReportSection title="Heart and Mediastinum" content={analysisResult.findings.heartAndMediastinum} />
                     <ReportSection title="Bones and Soft Tissues" content={analysisResult.findings.bonesAndSoftTissues} />
                  </div>
                </div>
                <ReportSection title="Impression" content={analysisResult.impression} isPrimary />
                <ReportSection title="Recommendations" content={analysisResult.recommendations} />
              </div>
            )}

            {analysisResult && (
              <div className="pt-6 border-t border-gray-200 animate-fade-in">
                <h2 className="text-2xl font-semibold text-gray-700 mb-4">3. Ask a Follow-up Question</h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={followUpQuery}
                    onChange={(e) => setFollowUpQuery(e.target.value)}
                    placeholder="e.g., What is 'Cardiomegaly'?"
                    className="flex-grow border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={handleAskFollowUpClick}
                    disabled={isLoadingGrounded || !followUpQuery.trim()}
                    className="flex-shrink-0 bg-indigo-600 text-white font-bold py-2 px-4 rounded-lg shadow-md hover:bg-indigo-700 disabled:bg-gray-400 transition-transform transform hover:scale-105 flex items-center gap-2"
                  >
                    {isLoadingGrounded ? <Spinner size="sm" /> : <SearchIcon className="h-5 w-5" />}
                     <span>Ask</span>
                  </button>
                </div>

                {isLoadingGrounded && <div className="flex justify-center items-center pt-8"><Spinner size="lg"/></div>}

                {groundedResponse && (
                  <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200 animate-fade-in">
                    <MarkdownRenderer text={groundedResponse.text} className="text-gray-700" />
                    {groundedResponse.sources && groundedResponse.sources.length > 0 && (
                       <div className="mt-4">
                        <button onClick={() => setIsSourcesVisible(!isSourcesVisible)} className="flex items-center text-sm font-medium text-gray-600 hover:text-gray-900">
                          {isSourcesVisible ? 'Hide Sources' : 'Show Sources'}
                          {isSourcesVisible ? <ChevronUpIcon className="ml-1 h-4 w-4" /> : <ChevronDownIcon className="ml-1 h-4 w-4" />}
                        </button>
                        {isSourcesVisible && (
                          <ul className="mt-2 list-disc list-inside space-y-1 text-sm">
                            {groundedResponse.sources.map((source, index) => (
                              <li key={index}>
                                <a href={source.uri} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                                  {source.title || 'Untitled Source'}
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;