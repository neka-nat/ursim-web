declare module '@novnc/novnc' {
  export default class RFB extends EventTarget {
    constructor(target:HTMLElement,url:string,options?:{shared?:boolean})
    disconnect():void
    scaleViewport:boolean
    resizeSession:boolean
    showDotCursor:boolean
    focusOnClick:boolean
    qualityLevel:number
    compressionLevel:number
    viewOnly:boolean
  }
}
