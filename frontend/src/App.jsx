import React, { useState, useRef, useEffect } from 'react';
import { Search, BookOpen, Quote, Sparkles, AlertCircle, Plus, X, ChevronDown, Check } from 'lucide-react';

function App() {
    const [query, setQuery] = useState('');
    const [libraryFilters, setLibraryFilters] = useState([]);
    const [referenceFilters, setReferenceFilters] = useState(['']);
    const [showLibraries, setShowLibraries] = useState(false);
    const libraryDropdownRef = useRef(null);
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [mode, setMode] = useState('semantic'); // 'semantic' or 'keyword'
    const [error, setError] = useState(null);

    const LIBRARIES = [
        "Book of Mormon",
        "Doctrine & Covenants",
        "Pearl of Great Price",
        "Old Testament",
        "New Testament",
        "General Conference"
    ];

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (libraryDropdownRef.current && !libraryDropdownRef.current.contains(event.target)) {
                setShowLibraries(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const toggleLibrary = (lib) => {
        setLibraryFilters(prev =>
            prev.includes(lib)
                ? prev.filter(l => l !== lib)
                : [...prev, lib]
        );
    };

    const handleReferenceChange = (index, value) => {
        const newFilters = [...referenceFilters];
        newFilters[index] = value;
        setReferenceFilters(newFilters);
    };

    const addReferenceFilter = () => {
        setReferenceFilters([...referenceFilters, '']);
    };

    const removeReferenceFilter = (index) => {
        if (referenceFilters.length === 1) {
            setReferenceFilters(['']); // Don't remove the last one, just clear it
            return;
        }
        const newFilters = referenceFilters.filter((_, i) => i !== index);
        setReferenceFilters(newFilters);
    };

    const handleSearch = async (e) => {
        e.preventDefault();
        if (!query.trim()) return;

        // Clean up empty reference filters
        const activeReferences = referenceFilters.filter(ref => ref.trim() !== '');

        setLoading(true);
        setError(null);
        try {
            const body = {
                query,
                search_type: mode,
                ...(libraryFilters.length > 0 && { library: libraryFilters }),
                ...(activeReferences.length > 0 && { reference: activeReferences }),
            };
            const response = await fetch('/api/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            if (!response.ok) throw new Error("Search failed");
            const data = await response.json();
            setResults(data);
        } catch (err) {
            setError("Failed to fetch results. Ensure backend is running.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
            {/* Header */}
            <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
                <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <BookOpen className="text-blue-700" size={28} />
                        <h1 className="text-xl font-bold tracking-tight text-slate-800">Smart Gospel Search</h1>
                    </div>
                </div>
            </header>

            <main className="max-w-3xl mx-auto px-4 py-12">
                {/* Search Box */}
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 mb-8">
                    <form onSubmit={handleSearch} className="space-y-4">
                        <div className="relative">
                            <input
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder={mode === 'semantic' ? "Search for a topic (e.g., 'faith in difficult times')..." : "Search for keywords..."}
                                className="w-full pl-12 pr-4 py-3 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                            />
                            <Search className="absolute left-4 top-3.5 text-slate-400" size={20} />
                        </div>

                        <div className="flex flex-col sm:flex-row gap-4 mb-4 items-start">
                            {/* Library Multiselect */}
                            <div className="relative w-full sm:w-1/3" ref={libraryDropdownRef}>
                                <button
                                    type="button"
                                    onClick={() => setShowLibraries(!showLibraries)}
                                    className="w-full flex items-center justify-between px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 outline-none transition text-sm bg-white hover:bg-slate-50"
                                >
                                    <span className="truncate mr-2">
                                        {libraryFilters.length === 0
                                            ? "All Libraries"
                                            : libraryFilters.length === 1
                                                ? libraryFilters[0]
                                                : `${libraryFilters.length} Libraries Selected`}
                                    </span>
                                    <ChevronDown size={16} className={`text-slate-400 transition-transform ${showLibraries ? 'rotate-180' : ''}`} />
                                </button>

                                {showLibraries && (
                                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 py-1 max-h-64 overflow-y-auto">
                                        <button
                                            type="button"
                                            onClick={() => { setLibraryFilters([]); setShowLibraries(false); }}
                                            className="w-full text-left px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 flex items-center gap-2 border-b border-slate-100"
                                        >
                                            <div className="w-4 h-4 rounded border border-slate-300 flex items-center justify-center">
                                                {libraryFilters.length === 0 && <Check size={12} className="text-blue-600" />}
                                            </div>
                                            All Libraries
                                        </button>
                                        {LIBRARIES.map((lib) => (
                                            <label
                                                key={lib}
                                                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                                            >
                                                <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${libraryFilters.includes(lib) ? 'bg-blue-600 border-blue-600' : 'border-slate-300 bg-white'}`}>
                                                    {libraryFilters.includes(lib) && <Check size={12} className="text-white" />}
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    className="sr-only"
                                                    checked={libraryFilters.includes(lib)}
                                                    onChange={() => toggleLibrary(lib)}
                                                />
                                                {lib}
                                            </label>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Dynamic References */}
                            <div className="flex-1 w-full space-y-2">
                                {referenceFilters.map((ref, index) => (
                                    <div key={index} className="flex gap-2">
                                        <input
                                            type="text"
                                            value={ref}
                                            onChange={(e) => handleReferenceChange(index, e.target.value)}
                                            placeholder="Filter by Reference (e.g. Alma, or 1 Nephi 3:7)"
                                            className="flex-1 px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition text-sm"
                                        />
                                        {referenceFilters.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => removeReferenceFilter(index)}
                                                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition shrink-0 border border-transparent hover:border-red-200"
                                                title="Remove reference"
                                            >
                                                <X size={20} />
                                            </button>
                                        )}
                                        {index === referenceFilters.length - 1 && (
                                            <button
                                                type="button"
                                                onClick={addReferenceFilter}
                                                className="p-2 text-blue-600 border border-blue-600 hover:bg-blue-50 rounded-lg transition shrink-0 flex items-center justify-center"
                                                title="Add another reference"
                                            >
                                                <Plus size={20} />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
                            <button
                                type="button"
                                onClick={() => setMode('semantic')}
                                className={`flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition ${mode === 'semantic' ? 'bg-blue-100 text-blue-800 border border-blue-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                            >
                                <Sparkles size={16} /> Semantic Search
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode('keyword')}
                                className={`flex items-center justify-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition ${mode === 'keyword' ? 'bg-blue-100 text-blue-800 border border-blue-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                            >
                                <Quote size={16} /> Keyword Search
                            </button>
                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full sm:w-auto sm:ml-auto bg-blue-700 hover:bg-blue-800 text-white px-6 py-2 rounded-md font-medium transition disabled:opacity-50"
                            >
                                {loading ? 'Searching...' : 'Search'}
                            </button>
                        </div>
                    </form>
                </div>

                {/* Error */}
                {error && (
                    <div className="flex items-center gap-2 text-red-600 bg-red-50 p-4 rounded-lg mb-6">
                        <AlertCircle size={20} />
                        {error}
                    </div>
                )}

                {/* Results */}
                <div className="space-y-6">
                    {results.map((item, idx) => (
                        <div key={idx} className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden hover:shadow-md transition">
                            <div className="bg-slate-50 px-6 py-2 border-b border-slate-100 flex justify-between items-center">
                                {item.url ? (
                                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-600 hover:text-blue-800 hover:underline text-sm">{item.reference}</a>
                                ) : (
                                    <span className="font-semibold text-slate-700 text-sm">{item.reference}</span>
                                )}
                                {/* {item.score && (
                                    <span className="text-xs text-slate-400 font-mono">Score: {item.score}</span>
                                )} */}
                            </div>
                            <div className="p-6">
                                <p className="text-slate-700 leading-relaxed">{item.text}</p>
                            </div>
                        </div>
                    ))}
                    {results.length === 0 && !loading && !error && (
                        <div className="text-center text-slate-400 py-12">
                            Enter a query to begin searching.
                        </div>
                    )}
                </div>
            </main>
        </div>
    );
}

export default App;