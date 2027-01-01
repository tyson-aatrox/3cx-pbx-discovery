import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {App,Button,ConfigProvider,Flex,Layout,Space,Typography} from 'antd';
import {FileAddOutlined,ImportOutlined,DownloadOutlined,UploadOutlined,PhoneOutlined} from '@ant-design/icons';
import 'antd/dist/reset.css';
import './styles.css';
import {flowMarkup} from './flowMarkup.js';

const {Header,Sider,Content,Footer}=Layout;

function LegacyDiscoveryShell(){
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let active=true;
    const editor=document.getElementById('flowDraftEditor');
    if(editor)editor.innerHTML=flowMarkup;
    const appearance=document.querySelector('.pbx-appearance-toggle');
    const appearanceHost=document.getElementById('discoveryAppearance');
    if(appearance&&appearanceHost)appearanceHost.append(appearance);
    import(/* @vite-ignore */ '/discovery.js?v=5.1.33')
      .then(()=>{if(active)setReady(true)})
      .catch(error=>{console.error('Discovery modules failed to load',error);if(active)setReady(true)});
    return ()=>{active=false};
  },[]);

  return <Layout className="discovery-app-shell">
    <Sider width={220} breakpoint="lg" collapsedWidth={0} className="discovery-sider">
      <div className="discovery-brand"><span className="discovery-brand-mark">A</span><div><strong>AATROX</strong><small>OPERATIONS</small></div></div>
      <Typography.Text className="discovery-product-label">PBX DISCOVERY</Typography.Text>
      <nav id="nav" className="discovery-navigation" aria-label="Discovery sections" />
      <div className="discovery-sider-footer">PBX Discovery · Preview 5.1.33</div>
    </Sider>
    <Layout>
      <Header className="discovery-header"><div className="discovery-product-title"><PhoneOutlined /><span>PBX Discovery</span></div><div id="discoveryAppearance" className="app-header-actions" aria-label="Appearance settings" /></Header>
      <Content className="discovery-content">
        <Flex className="discovery-page-heading d-project-header" align="center" justify="space-between" gap={12} wrap>
          <div className="discovery-header-title"><Typography.Title id="heading" level={2}>Overview</Typography.Title><Typography.Text id="subtitle">Shared project foundation</Typography.Text></div>
          <Space id="projectActions" wrap>
            <Button id="new" icon={<FileAddOutlined />}>New project</Button><Button id="export" icon={<DownloadOutlined />}>Export</Button><Button id="import" icon={<ImportOutlined />}>Import</Button><Button id="downloadCustomerWorkbook" icon={<DownloadOutlined />}>Download workbook</Button><Button id="importCustomerWorkbook" icon={<UploadOutlined />}>Import customer workbook</Button>
            <input id="file" type="file" accept=".json,application/json" hidden /><input id="customerWorkbookFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden />
          </Space>
        </Flex>
        <Typography.Paragraph id="notice" role="status" aria-live="polite" />
        <section className="discovery-panel" id="content" />
        <section id="discoveryFlowMount" hidden><div id="discoveryFlowList" /><div id="flowInboundHeader" hidden /><div hidden><div id="flowDiscoveryLayout" /><button id="flowEditDraft" /><button id="flowNewDraft" /><button id="flowBack" /><button id="flowRefresh" /><div id="flowCounts" /><div id="flowCoverage" /></div><div id="flowDraftEditor" className="flow-draft-editor" hidden /></section>
        <nav className="discovery-step-navigation" aria-label="Consultation step navigation"><Button id="back">Back</Button><Space><Button id="save">Save</Button><Button id="saveMenuToggle" aria-label="Save and set status" aria-haspopup="menu" aria-expanded="false">⌄</Button><div id="saveMenu" role="menu" hidden><div>SAVE AND SET AS</div><button type="button" role="menuitem" data-save-status="not-started">Not Started</button><button type="button" role="menuitem" data-save-status="in-progress">In Progress</button><button type="button" role="menuitem" data-save-status="awaiting-information">Awaiting Information</button><button type="button" role="menuitem" data-save-status="complete">Complete</button></div><Button id="next" type="primary">Next</Button></Space></nav>
      </Content><Footer className="discovery-footer">Aatrox Communications · PBX Discovery</Footer>
    </Layout>{!ready&&<div className="discovery-loading" role="status">Loading Discovery…</div>}
  </Layout>;
}

createRoot(document.getElementById('root')).render(<ConfigProvider theme={{token:{colorPrimary:'#F46D35',borderRadius:7,fontFamily:'Inter, system-ui, sans-serif'},components:{Layout:{headerBg:'#ffffff',siderBg:'#172b46'},Button:{controlHeight:36}}}}><App><LegacyDiscoveryShell /></App></ConfigProvider>);
